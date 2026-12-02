import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

import db from "App/db/db";

import { getMembershipPointIds } from "../utils/getAnnotationMembershipVertices";
import { getZoneOffset, isOffsetZone } from "../utils/offsetZonePredicates";

// Mirrors the offset zones of the project to the 3D scene: the image of each
// base map is masked where its zones are, and each zone (its part of the
// image + its annotations) is shifted along the normal of the base map —
// see ImagesManager.setOffsetZones. Mounted once from MainThreedEditor.
//
// Independent from the « Traits de coupe et zones décalées » switch and from
// the module: that switch only hides the frontiers of the zones, the shifts
// stay applied.
//
// The applying is delegated to ImagesManager, which RECORDS the zones: base
// map meshes are attached asynchronously (texture load) and re-apply them.
// `rendererIsReady` is a dependency for the same reason as in
// useApplyBaseMapOpacityIn3d.

const toRefs = (refs, pointsById) =>
  (refs ?? [])
    .map((ref) => {
      const row = pointsById[ref?.id];
      if (!row) return null;
      return ref.type
        ? { x: row.x, y: row.y, type: ref.type }
        : { x: row.x, y: row.y };
    })
    .filter(Boolean);

export default function useApplyOffsetZonesIn3d({ rendererIsReady } = {}) {
  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);

  const zonesByBaseMapId = useLiveQuery(async () => {
    if (!projectId) return {};
    const zoneRows = await db.annotations
      .where("projectId")
      .equals(projectId)
      .filter((a) => !a.deletedAt && isOffsetZone(a))
      .toArray();
    if (zoneRows.length === 0) return {};
    const pointIds = [...new Set(zoneRows.flatMap(getMembershipPointIds))];
    const pointsById = {};
    (await db.points.bulkGet(pointIds)).forEach((point) => {
      if (point && !point.deletedAt) pointsById[point.id] = point;
    });
    const result = {};
    zoneRows.forEach((row) => {
      if (!row.baseMapId) return;
      (result[row.baseMapId] ??= []).push({
        id: row.id,
        zoneOffset: getZoneOffset(row),
        points: toRefs(row.points, pointsById),
        cuts: (row.cuts ?? []).map((cut) => ({
          points: toRefs(cut?.points, pointsById),
        })),
      });
    });
    return result;
  }, [projectId]);

  // Base maps that received zones: cleared when their last zone goes.
  const appliedIdsRef = useRef(new Set());

  // effect

  useEffect(() => {
    if (!zonesByBaseMapId) return;
    const imagesManager = getActiveThreedEditor()?.sceneManager?.imagesManager;
    if (!imagesManager?.setOffsetZones) return;
    const nextIds = new Set(Object.keys(zonesByBaseMapId));
    new Set([...appliedIdsRef.current, ...nextIds]).forEach((baseMapId) => {
      imagesManager.setOffsetZones(baseMapId, zonesByBaseMapId[baseMapId]);
    });
    appliedIdsRef.current = nextIds;
  }, [rendererIsReady, zonesByBaseMapId]);
}
