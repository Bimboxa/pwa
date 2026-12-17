import { useDispatch, useSelector } from "react-redux";

import {
  setMeshBrushCreateAnnotation,
  setMeshBrushEdgeAnnotationType,
  setMeshBrushPartMode,
} from "Features/mapEditor/mapEditorSlice";

import {
  Box,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import ToggleEdgeScope from "Features/meshPaint/components/ToggleEdgeScope";

import { MESH_PAINT_PART_TYPES } from "Features/meshPaint/constants/meshPaintConstants";
import {
  getEffectiveMeshBrushPartType,
  resolveBrushDrawingShape,
} from "Features/meshPaint/utils/meshBrushTools";

const ROW_SX = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 1,
};
const BUTTON_SX = { py: 0.25, px: 1, textTransform: "none" };

// « Options de peinture » of the « Pinceau » armed in the 2D editor: the
// options of the brush of the 3D editor, on the SAME state (mapEditor
// slice), read at click time.
//
// - hasImportedVectors (base map imported from a vector file): « Partie
//   peinte » — what a click takes of a vector (hooks/
//   useBaseMapVectorBrushClick; a vector always gives an annotation);
// - isLinePartTarget (Ligne template, « Partie » target): « Créer une
//   annotation » — off, a click paints the segment (a part linked to its
//   surface, or the segment of a line taking the template); on, it creates
//   an independent annotation (hostParts/hooks/useHostPartBrushClick);
// - both: « Arêtes peintes » (what one click covers) and « Annotation
//   créée » (line / band).
// « Ignorer les arêtes de facettes » has no 2D meaning (no facet seams).
export default function SectionVectorBrushOptions({
  hasImportedVectors = true,
  isLinePartTarget = false,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Options de peinture";
  const captionS = "Vecteurs importés du fond de plan";
  const createAnnotationS = "Créer une annotation";
  const paintHintS =
    "Peindre : partie liée à sa surface ; sur une ligne ou une bande, le segment prend le gabarit.";
  const createHintS =
    "Une annotation indépendante est créée sur les arêtes, sans modifier l'annotation survolée.";
  const partS = "Partie peinte";
  const faceS = "Facette";
  const edgeS = "Arête";
  const edgeScopeS = "Arêtes peintes";
  const edgeAnnotationS = "Annotation créée";
  const lineS = "Ligne";
  const stripS = "Bande";
  const faceHintS =
    "Une ligne n'a pas de facette : le pinceau y peint toujours des arêtes.";

  // data

  const partType = useSelector((s) =>
    getEffectiveMeshBrushPartType(
      resolveBrushDrawingShape(s.annotations.newAnnotation),
      s.mapEditor.meshBrushPartMode
    )
  );
  const edgeAnnotationType = useSelector(
    (s) => s.mapEditor.meshBrushEdgeAnnotationType
  );
  const createAnnotation = useSelector(
    (s) => s.mapEditor.meshBrushCreateAnnotation
  );

  // helpers

  const isFace = partType === MESH_PAINT_PART_TYPES.FACE;

  // render

  if (!partType) return null;

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {titleS}
          </Typography>
          {hasImportedVectors && !isLinePartTarget && (
            <Typography variant="caption" color="text.secondary">
              {captionS}
            </Typography>
          )}
        </Box>
        {hasImportedVectors && (
          <Box sx={ROW_SX}>
            <Typography variant="caption" color="text.secondary">
              {partS}
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={partType}
              onChange={(e, value) => {
                if (value) dispatch(setMeshBrushPartMode(value));
              }}
            >
              <ToggleButton value={MESH_PAINT_PART_TYPES.FACE} sx={BUTTON_SX}>
                {faceS}
              </ToggleButton>
              <ToggleButton value={MESH_PAINT_PART_TYPES.EDGE} sx={BUTTON_SX}>
                {edgeS}
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}
        {hasImportedVectors && isFace && (
          <Typography variant="caption" color="text.secondary">
            {faceHintS}
          </Typography>
        )}
        <Box sx={ROW_SX}>
          <Typography variant="caption" color="text.secondary">
            {edgeScopeS}
          </Typography>
          <ToggleEdgeScope />
        </Box>
        {isLinePartTarget && (
          <Box sx={ROW_SX}>
            <Typography variant="caption" color="text.secondary">
              {createAnnotationS}
            </Typography>
            <Switch
              size="small"
              checked={Boolean(createAnnotation)}
              onChange={(e) =>
                dispatch(setMeshBrushCreateAnnotation(e.target.checked))
              }
            />
          </Box>
        )}
        {isLinePartTarget && (
          <Typography variant="caption" color="text.secondary">
            {createAnnotation ? createHintS : paintHintS}
          </Typography>
        )}
        <Box sx={ROW_SX}>
          <Typography variant="caption" color="text.secondary">
            {edgeAnnotationS}
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={edgeAnnotationType === "STRIP" ? "STRIP" : "POLYLINE"}
            onChange={(e, value) => {
              if (value) dispatch(setMeshBrushEdgeAnnotationType(value));
            }}
          >
            <ToggleButton value="POLYLINE" sx={BUTTON_SX}>
              {lineS}
            </ToggleButton>
            <ToggleButton value="STRIP" sx={BUTTON_SX}>
              {stripS}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>
      </Box>
    </WhiteSectionGeneric>
  );
}
