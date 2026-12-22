import { useMemo } from "react";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import { isLevelPlane } from "../utils/levelPlanePredicates";

// Walls a level plane can carry: the extruded lines.
function isWall(annotation) {
  return (
    annotation?.type === "POLYLINE" &&
    Number(annotation.height) > 0 &&
    !annotation.isLevelPlane
  );
}

// Resolved (px) level planes and VISIBLE walls of the main base map, in the
// selected scope.
export default function useLevelPlanes() {
  // data

  const baseMap = useMainBaseMap();
  const annotations = useAnnotationsV2({
    filterByMainBaseMap: true,
    caller: "useLevelPlanes",
  });

  // helpers

  return useMemo(() => {
    const rows = (annotations ?? []).filter(
      (a) => a?.baseMapId === baseMap?.id
    );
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
