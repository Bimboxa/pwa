import { useMemo } from "react";
import { useSelector } from "react-redux";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useBaseMap from "Features/baseMaps/hooks/useBaseMap";

import isOpeningAnnotation from "Features/annotations/utils/isOpeningAnnotation";

import { isLevelPlane } from "../utils/levelPlanePredicates";

// Walls fitted to the level planes: every line (POLYLINE, whatever its
// thickness unit — px or cm), the openings left out.
function isWall(annotation) {
  return annotation?.type === "POLYLINE" && !isOpeningAnnotation(annotation);
}

// Resolved (px) level planes and VISIBLE walls (lines) of a base map, in the
// selected scope. `baseMapId`: the base map of a given plane (a plane
// selected in the 3D editor may sit on another base map than the main one);
// the main base map by default.
export default function useLevelPlanes(baseMapId) {
  // data

  const mainBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const baseMap = useBaseMap({ id: baseMapId ?? mainBaseMapId });
  const annotations = useAnnotationsV2({ caller: "useLevelPlanes" });

  // helpers

  return useMemo(() => {
    const rows = baseMap?.id
      ? (annotations ?? []).filter((a) => a?.baseMapId === baseMap.id)
      : [];
    return {
      baseMap,
      levelPlanes: rows.filter(isLevelPlane).sort((a, b) =>
        String(a.label ?? "").localeCompare(String(b.label ?? ""), "fr", {
          numeric: true,
        })
      ),
      walls: rows.filter((a) => isWall(a) && !a.hidden),
    };
  }, [annotations, baseMap]);
}
