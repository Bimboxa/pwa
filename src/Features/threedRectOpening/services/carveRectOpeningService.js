import { Box3, BoxGeometry, Matrix4, Mesh, Vector3 } from "three";

import db from "App/db/db";

import { commitAnnotationIntersections } from "Features/annotationIntersection/services/intersectAnnotationsService";
import {
  BAKE_SUBTRACTION_REASONS,
  buildBakedSubtractionMesh,
  isAnnotationSubtractionBakeable,
} from "Features/annotationMesh3d/services/bakeAnnotationSubtractionsService";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import { MERGED_SOLID_MATERIAL } from "Features/threedEditor/js/utilsAnnotationsManager/buildMergedWorldSolid";
import { isObjectChainVisible } from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";

// « Ouverture rectangulaire » (3D): carves the box of the opening, for good,
// out of every displayed annotation it goes through. The boolean is the one
// of « Soustraire définitivement » (buildBakedSubtractionMesh), run with the
// box as the only cutter: each host becomes — or stays — an `isMesh3d`
// annotation (« Réinitialiser » brings a converted one back), no cutter
// annotation and no relation is written. Everything is planned first, then
// written in one go (commitAnnotationIntersections: one write per table, ONE
// undo step).
//
// The cutter starts FRONT_MARGIN_M in front of the opening plane, on the
// viewer's side: a box face lying exactly on the host face would leave the
// boolean to decide between two coplanar faces. On a flat face that margin
// only crosses air. A box centred in depth on the cursor point (corner
// anchor, `depthCentered`) has no face on the host face: no margin.
export const FRONT_MARGIN_M = 0.01;

export const RECT_OPENING_REFUSED_REASONS = {
  NO_EDITOR: "NO_EDITOR",
  NO_BOX: "NO_BOX",
};

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

const refused = (reason) => ({ status: "refused", reason });

function isCarvableHost(annotation) {
  if (!annotation?.id || isForeignFootprintId(annotation.id)) return false;
  if (annotation.isOpening || annotation.isMeshCell) return false;
  if (annotation.isBaseMapAnnotation) return false;
  return isAnnotationSubtractionBakeable(annotation);
}

// The box as a closed solid posed in WORLD space.
export function buildRectOpeningCutter(box) {
  const toVector = ({ x, y, z }) => new Vector3(x, y, z);
  const n = toVector(box.n);
  const margin = box.depthCentered ? 0 : FRONT_MARGIN_M;
  const cutter = new Mesh(
    new BoxGeometry(box.sizeU, box.sizeV, box.depth + margin),
    MERGED_SOLID_MATERIAL
  );
  cutter.userData.role = "SOLID";
  cutter.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(toVector(box.u), toVector(box.v), n)
  );
  cutter.position
    .copy(toVector(box.center))
    .addScaledVector(n, (margin - box.depth) / 2);
  cutter.updateMatrixWorld(true);
  return cutter;
}

// Ids (among `ids`) of the annotations carrying glued openings (doors,
// windows): their displayed solid is not the one the bake builds.
async function getOpeningHostIds(ids) {
  if (!ids.length) return new Set();
  const rels = await db.relAnnotationOpenings
    .where("hostAnnotationId")
    .anyOf(ids)
    .toArray();
  return new Set(
    rels.filter((rel) => !rel.deletedAt).map((rel) => rel.hostAnnotationId)
  );
}

// box: computeRectOpeningBox result (WORLD). editor: the active ThreedEditor.
//
// Returns { status: "done", count, skipped: { HOST, FAILED } } — count: the
// annotations carved — or { status: "refused", reason }.
export default async function carveRectOpeningService({
  box,
  editor,
  dispatch,
}) {
  const manager = editor?.sceneManager?.annotationsManager;
  const baseMapsById = editor?.sceneManager?.imagesManager?.baseMapsMap;
  if (!manager || !baseMapsById) {
    return refused(RECT_OPENING_REFUSED_REASONS.NO_EDITOR);
  }
  if (!box) return refused(RECT_OPENING_REFUSED_REASONS.NO_BOX);

  const cutter = buildRectOpeningCutter(box);
  try {
    const cutterBox = new Box3().setFromObject(cutter);

    // 1. The hosts: what the scene shows around the box.
    const hosts = [];
    const objectBox = new Box3();
    for (const [id, object] of Object.entries(
      manager.annotationsObjectsMap ?? {}
    )) {
      if (!object || !isObjectChainVisible(object)) continue;
      objectBox.setFromObject(object);
      if (objectBox.isEmpty() || !objectBox.intersectsBox(cutterBox)) continue;
      const source = manager.getAnnotationSource?.(id);
      if (isCarvableHost(source)) hosts.push(source);
    }
    const openingHostIds = await getOpeningHostIds(hosts.map(({ id }) => id));

    // 2. Plan every carve before writing anything.
    const skipped = { HOST: 0, FAILED: 0 };
    const plans = [];
    const buildOptions = manager.getBuildOptions?.() ?? {};
    for (const host of hosts) {
      if (openingHostIds.has(host.id)) {
        skipped.HOST += 1;
        continue;
      }
      const baked = await buildBakedSubtractionMesh({
        host,
        targets: [],
        baseMapsById,
        buildOptions,
        cutterObjects: [cutter],
      });
      await yieldToBrowser();
      if (baked.status === "done") {
        plans.push({
          hostId: host.id,
          mesh: baked.mesh,
          baseOffsetZ: 0,
          metrics: baked.metrics,
        });
      } else if (baked.reason !== BAKE_SUBTRACTION_REASONS.NO_INTERSECTION) {
        skipped.FAILED += 1;
      }
    }

    // 3. One write.
    const count = await commitAnnotationIntersections({ plans, dispatch });
    return { status: "done", count, skipped };
  } finally {
    cutter.geometry.dispose();
  }
}
