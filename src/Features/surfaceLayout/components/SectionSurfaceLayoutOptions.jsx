import { useMemo } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setSurfaceLayoutOverlap,
  setSurfaceLayoutRotated,
} from "Features/mapEditor/mapEditorSlice";

import { selectSurfaceLayoutTemplateId } from "Features/surfaceLayout/utils/surfaceLayoutSelectors";

import { Alert, Box, Switch, Typography } from "@mui/material";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import getSurfaceLayoutPlateSize from "Features/surfaceLayout/utils/getSurfaceLayoutPlateSize";

const formatMeters = (value) =>
  `${Number(value.toFixed(3)).toLocaleString("fr-FR")} m`;

// Options of « Calepinage surface » in the drawing helper (3D editor): the
// plate laid by a click (its dimensions come from the RECTANGLE template),
// its quarter turn (R) and the « Avec recouvrement » mode.
export default function SectionSurfaceLayoutOptions() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Plaque";
  const alongParallelS = "Le long des rangées";
  const alongProfileS = "Hauteur de rangée";
  const rotateS = "Tourner de 90°";
  const overlapS = "Avec recouvrement";
  const overlapOnS =
    "Surface courbe : les plaques gardent leur largeur réelle et se recouvrent là où la surface se resserre.";
  const overlapOffS =
    "Les plaques sont jointives : sur une surface courbe, elles se déforment en conservant leur surface.";
  const noSizeS =
    "Le modèle n'a pas de dimensions : renseignez la largeur et la hauteur du rectangle.";

  // data

  const templateId = useSelector(selectSurfaceLayoutTemplateId);
  const draft = useSelector((s) => s.annotations.newAnnotation);
  const overlap = useSelector((s) => s.mapEditor.surfaceLayoutOverlap);
  const rotated = useSelector((s) => s.mapEditor.surfaceLayoutRotated);
  const annotationTemplates = useAnnotationTemplates();

  // helpers

  const template = useMemo(
    () =>
      (annotationTemplates || []).find((item) => item?.id === templateId) ??
      null,
    [annotationTemplates, templateId]
  );
  const plateSize = getSurfaceLayoutPlateSize(template ?? draft, rotated);

  // render

  if (!templateId) return null;

  if (!plateSize) {
    return (
      <Alert severity="warning" sx={{ py: 0, fontSize: "0.8125rem" }}>
        {noSizeS}
      </Alert>
    );
  }

  const rowSx = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 1,
  };

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {titleS}
        </Typography>
        <Box sx={rowSx}>
          <Typography variant="caption" color="text.secondary">
            {alongParallelS}
          </Typography>
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {formatMeters(plateSize.lx)}
          </Typography>
        </Box>
        <Box sx={rowSx}>
          <Typography variant="caption" color="text.secondary">
            {alongProfileS}
          </Typography>
          <Typography variant="caption" sx={{ fontWeight: 600 }}>
            {formatMeters(plateSize.ly)}
          </Typography>
        </Box>
        {!plateSize.isSquare && (
          <Box sx={rowSx}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <Typography variant="caption" color="text.secondary">
                {rotateS}
              </Typography>
              <Box
                sx={{
                  px: 0.5,
                  borderRadius: 0.5,
                  bgcolor: "action.hover",
                  color: "text.secondary",
                  fontSize: "0.65rem",
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                R
              </Box>
            </Box>
            <Switch
              size="small"
              checked={Boolean(rotated)}
              onChange={(e) =>
                dispatch(setSurfaceLayoutRotated(e.target.checked))
              }
            />
          </Box>
        )}
        <Box sx={rowSx}>
          <Typography variant="caption" color="text.secondary">
            {overlapS}
          </Typography>
          <Switch
            size="small"
            checked={Boolean(overlap)}
            onChange={(e) =>
              dispatch(setSurfaceLayoutOverlap(e.target.checked))
            }
          />
        </Box>
        <Typography variant="caption" color="text.secondary">
          {overlap ? overlapOnS : overlapOffS}
        </Typography>
      </Box>
    </WhiteSectionGeneric>
  );
}
