import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";

import { MESH_PAINT_SYNC_STATES } from "Features/meshPaint/constants/meshPaintConstants";
import { getMeshPaintMetricsByBaseMapId } from "Features/meshPaint/utils/getMeshPaintMetrics";
import getMeshPaintPartQties from "Features/meshPaint/utils/getMeshPaintPartQties";
import buildHostPartsModel from "Features/hostParts/utils/buildHostPartsModel";

import {
  getPartLinkMode,
  isBusinessObjectPartLink,
} from "../utils/businessObjectPartLinks";
import {
  findHostPart,
  indexHostParts,
  measureHostPart,
} from "../utils/businessObjectHostPartLinks";

const EMPTY = [];
const EMPTY_DATA = { rows: EMPTY, modelByHostId: {} };

const isLive = (row) => Boolean(row) && !row.deletedAt;

// Normalized models (buildHostPartsModel) of the hosts of the part links
// picked in 2D — their parts are measured on the live geometry.
async function loadHostModels(rows) {
  const hostIds = [
    ...new Set(
      rows.filter((row) => row.hostPart).map((row) => row.hostAnnotationId)
    ),
  ];
  if (hostIds.length === 0) return {};
  const hosts = (await db.annotations.bulkGet(hostIds)).filter(
    (host) => isLive(host) && host.type === "POLYGON" && !host.isMesh3d
  );
  const pointIds = new Set();
  const add = (refs) =>
    (refs ?? []).forEach((ref) => ref?.id && pointIds.add(ref.id));
  hosts.forEach((host) => {
    add(host.points);
    add(host.innerPoints);
    (host.cuts ?? []).forEach((cut) => add(cut?.points));
  });
  const points = pointIds.size ? await db.points.bulkGet([...pointIds]) : [];
  const positions = new Map(
    points.filter(isLive).map((p) => [p.id, { x: p.x, y: p.y }])
  );
  const modelByHostId = {};
  hosts.forEach((host) => {
    modelByHostId[host.id] = buildHostPartsModel(host, positions);
  });
  return modelByHostId;
}

// Measured "Lien par partie" rows (see utils/businessObjectPartLinks) of the
// selected scope: the faces / edges of annotations linked to — or excluded
// from — business objects, with their quantity.
//
// listingId: the objects' listing; businessObjectId: one object (wins);
// neither: every part link of the project (editors' layers).
// => [{id, businessObjectId, listingId, annotationId (host), baseMapId, mode,
//      partType, surface (m²), length (ml), counted, isOrphan,
//      hostPartKey (2D part: its current key on the host), row}]
// counted: false for an orphan (the face / edge is gone from its host) or a
// part on a base map without scale — listed, not counted.
// A part picked in 3D is measured on its geometric snapshot (re-synced on its
// host by the 3D editor); a part picked in 2D (row.hostPart) on the live
// geometry of its host, found by point ids.
export default function useBusinessObjectPartLinks({
  listingId,
  businessObjectId,
  enabled = true,
} = {}) {
  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  const data = useLiveQuery(async () => {
    if (!enabled || !db.meshPaints) return EMPTY_DATA;
    let all;
    if (businessObjectId || listingId) {
      const id =
        listingId ??
        (await db.businessObjects.get(businessObjectId))?.listingId;
      if (!id) return EMPTY_DATA;
      all = await db.meshPaints.where("listingId").equals(id).toArray();
    } else {
      if (!projectId) return EMPTY_DATA;
      all = await db.meshPaints.where("projectId").equals(projectId).toArray();
    }
    const rows = all.filter(
      (row) =>
        !row.deletedAt &&
        isBusinessObjectPartLink(row) &&
        !row.sync?.provisional &&
        (!businessObjectId || row.businessObjectId === businessObjectId) &&
        (row.scopeId ?? null) === (scopeId ?? null)
    );
    if (rows.length === 0) return EMPTY_DATA;
    return { rows, modelByHostId: await loadHostModels(rows) };
  }, [enabled, projectId, scopeId, listingId, businessObjectId]);

  const rows = data?.rows ?? EMPTY;
  const modelByHostId = data?.modelByHostId;
  const hasRows = rows.length > 0;
  // Same gate as usePaintedPartsQties: the base maps are only queried once a
  // part link exists (`includeDetails` flips with the gate, so the live
  // query re-runs when the first link lands).
  const { value: baseMaps } = useBaseMaps(
    hasRows
      ? { includeDetails: true, includeDisabledListings: true }
      : { filterByProjectId: null }
  );

  // main

  return useMemo(() => {
    if (!rows.length) return EMPTY;
    const metricsByBaseMapId = getMeshPaintMetricsByBaseMapId(baseMaps ?? []);
    const indexByHostId = {};
    return rows.map((row) => {
      const metrics = metricsByBaseMapId[row.baseMapId] ?? null;
      let qties;
      let isOrphan;
      // current key of a 2D part on its host (its stored key may be stale)
      let hostPartKey = null;
      if (row.hostPart) {
        const hostId = row.hostAnnotationId;
        if (!(hostId in indexByHostId)) {
          const model = modelByHostId?.[hostId];
          indexByHostId[hostId] = model ? indexHostParts(model) : null;
        }
        const found = findHostPart(indexByHostId[hostId], row.hostPart, {
          useSnapshot: true,
        });
        isOrphan = !found;
        hostPartKey = found ? (found.zone ?? found.segment).key : null;
        qties = measureHostPart(found, metrics);
      } else {
        isOrphan = row.sync?.state === MESH_PAINT_SYNC_STATES.ORPHAN;
        qties = getMeshPaintPartQties(row, metrics);
      }
      return {
        id: row.id,
        businessObjectId: row.businessObjectId,
        listingId: row.listingId,
        annotationId: row.hostAnnotationId,
        baseMapId: row.baseMapId,
        mode: getPartLinkMode(row),
        partType: row.partType,
        surface: qties.surface,
        length: qties.length,
        counted: qties.enabled && !isOrphan,
        isOrphan,
        hostPartKey,
        row,
      };
    });
  }, [rows, modelByHostId, baseMaps]);
}
