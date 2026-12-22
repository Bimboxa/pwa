import { useMemo } from "react";
import { useSelector } from "react-redux";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useBaseMap from "Features/baseMaps/hooks/useBaseMap";

import isOpeningAnnotation from "Features/annotations/utils/isOpeningAnnotation";

import { isLevelPlane } from "../utils/levelPlanePredicates";

// Walls fitted to the level planes: every line (POLYLINE, whatever its
// thickness unit — px or cm) and every strip (STRIP: a line toggled to a
// band, extruded as a wall too), the openings left out.
const WALL_TYPES = ["POLYLINE", "STRIP"];

// A thick wall (strip, or line with a width in cm) is extruded from its
// footprint: its head rides on its foot (top = foot + height + offsetTop),
// while the head of a thin wall (px line) is fixed — the two conventions of
// the 3D builders, see computeWallsLevelFit.
function isThickWall(annotation) {
  return annotation?.type === "STRIP" || annotation?.strokeWidthUnit === "CM";
}

function isWall(annotation) {
  return (
    WALL_TYPES.includes(annotation?.type) && !isOpeningAnnotation(annotation)
  );
}

// Resolved (px) level planes and VISIBLE walls (lines, tagged
// `topFollowsFoot`) of a base map, in the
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
      walls: rows
        .filter((a) => isWall(a) && !a.hidden)
        .map((a) => ({ ...a, topFollowsFoot: isThickWall(a) })),
    };
  }, [annotations, baseMap]);
}
