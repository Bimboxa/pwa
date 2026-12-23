import db, { withHardDelete } from "App/db/db";
import store from "App/store";

import { setSelectedScopeId } from "Features/scopes/scopesSlice";

import cutAnnotationsByAnnotationService from "Features/annotationCut/services/cutAnnotationsByAnnotationService";
import carveRectOpeningService from "Features/threedRectOpening/services/carveRectOpeningService";
import computeRectOpeningBox from "Features/threedRectOpening/utils/computeRectOpeningBox";

import sceneToEditorInputs, {
  getBaseMapAnnotationProps,
} from "../shared/sceneToEditorInputs";

// Runs a command of the app on the scene loaded in the editor.
//
// The cut commands are services: they read the annotation rows from the
// database (Dexie) and write the pieces back to it. The scene is therefore
// stored first, the way the app stores it — point coordinates in db.points,
// normalized against the base map image, the annotation only holding
// references — and read back after the command.
//
//   operation: { type: "CUT_BY_ANNOTATION", cutterId }
//     « Couper »: the cutter cuts every annotation it goes through
//   operation: { type: "RECT_OPENING", position, normal, viewDirection,
//                width, height, depth, anchor? }
//     « Ouverture rectangulaire »: a box carved out of what it crosses
//     (world coordinates, metres, +Y up)

const HARNESS_SCOPE_ID = "harness-scope";

const toVector = ([x, y, z]) => ({ x, y, z });

const OPERATIONS = {
  CUT_BY_ANNOTATION: ({ operation, annotations, editor }) =>
    cutAnnotationsByAnnotationService({
      cutter: annotations.find(({ id }) => id === operation.cutterId),
      editor,
      dispatch: store.dispatch,
    }),
  RECT_OPENING: ({ operation, editor }) =>
    carveRectOpeningService({
      box: computeRectOpeningBox({
        position: toVector(operation.position),
        normal: toVector(operation.normal),
        viewDirection: toVector(operation.viewDirection),
        width: operation.width,
        height: operation.height,
        depth: operation.depth,
        anchor: operation.anchor ?? "CENTER",
      }),
      editor,
      dispatch: store.dispatch,
    }),
};

// --- resolved annotation <-> stored rows ---

const RING_FIELDS = ["points", "innerPoints"];

function toStoredRows(annotation, baseMap) {
  const { width, height } = baseMap.getImageSize();
  const pointRows = [];
  const toRefs = (ring) =>
    ring.map(({ x, y, ...ref }) => {
      pointRows.push({
        id: ref.id,
        x: x / width,
        y: y / height,
        baseMapId: annotation.baseMapId,
      });
      return ref;
    });
  const row = { ...annotation };
  RING_FIELDS.forEach((field) => {
    if (annotation[field]) row[field] = toRefs(annotation[field]);
  });
  if (annotation.cuts) {
    row.cuts = annotation.cuts.map((cut) => ({
      ...cut,
      points: toRefs(cut.points),
    }));
  }
  return { row, pointRows };
}

async function toResolvedAnnotation(row, baseMap) {
  const { width, height } = baseMap.getImageSize();
  const refs = [
    ...RING_FIELDS.flatMap((field) => row[field] ?? []),
    ...(row.cuts ?? []).flatMap((cut) => cut.points ?? []),
  ];
  const pointRows = await db.points.bulkGet(refs.map(({ id }) => id));
  const pointsById = new Map(
    pointRows.filter(Boolean).map((point) => [point.id, point])
  );
  const toRing = (ring) =>
    ring.map((ref) => ({
      ...ref,
      x: (pointsById.get(ref.id)?.x ?? ref.x) * width,
      y: (pointsById.get(ref.id)?.y ?? ref.y) * height,
    }));
  const annotation = { ...row, ...getBaseMapAnnotationProps(baseMap) };
  RING_FIELDS.forEach((field) => {
    if (row[field]) annotation[field] = toRing(row[field]);
  });
  if (row.cuts) {
    annotation.cuts = row.cuts.map((cut) => ({
      ...cut,
      points: toRing(cut.points),
    }));
  }
  return annotation;
}

export default async function runOperation({ scene, editor }) {
  const run = OPERATIONS[scene.operation?.type];
  if (!run) {
    throw new Error(`[harness] unknown operation "${scene.operation?.type}"`);
  }
  const { baseMaps, annotations } = sceneToEditorInputs(scene);
  const baseMapsById = Object.fromEntries(baseMaps.map((b) => [b.id, b]));

  // annotations are scope content: the app refuses to write one while no
  // scope is selected
  store.dispatch(setSelectedScopeId(HARNESS_SCOPE_ID));
  await withHardDelete(async () => {
    await db.annotations.clear();
    await db.points.clear();
  });
  const stored = annotations.map((annotation) =>
    toStoredRows(annotation, baseMapsById[annotation.baseMapId])
  );
  await db.points.bulkAdd(stored.flatMap(({ pointRows }) => pointRows));
  await db.annotations.bulkAdd(stored.map(({ row }) => row));

  const result = await run({ operation: scene.operation, annotations, editor });

  // the scene's annotations first, in their order, then the created pieces
  const order = new Map(annotations.map(({ id }, index) => [id, index]));
  const rows = (await db.annotations.toArray())
    .filter((row) => !row.deletedAt)
    .sort(
      (a, b) =>
        (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) ||
        String(a.id).localeCompare(String(b.id))
    );
  const resolved = await Promise.all(
    rows.map((row) => toResolvedAnnotation(row, baseMapsById[row.baseMapId]))
  );
  // plain data only: the result crosses the page boundary
  return JSON.parse(JSON.stringify({ result, annotations: resolved }));
}
