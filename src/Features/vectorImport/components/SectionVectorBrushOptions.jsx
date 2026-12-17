import { useDispatch, useSelector } from "react-redux";

import {
  setMeshBrushEdgeAnnotationType,
  setMeshBrushPartMode,
} from "Features/mapEditor/mapEditorSlice";

import {
  Box,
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

// « Options de peinture » of the « Pinceau » armed in the 2D editor on a
// base map imported from a vector file: the options of the brush of the 3D
// editor that apply to its vectors, on the SAME state (mapEditor slice) —
// « Partie peinte », « Arêtes peintes », « Annotation créée ». Read at click
// time by hooks/useBaseMapVectorBrushClick. « Créer une annotation » and
// « Ignorer les arêtes de facettes » have no 2D meaning: a vector always
// gives an annotation and has no facet seams.
export default function SectionVectorBrushOptions() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Options de peinture";
  const captionS = "Vecteurs importés du fond de plan";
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
          <Typography variant="caption" color="text.secondary">
            {captionS}
          </Typography>
        </Box>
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
        {isFace && (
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
