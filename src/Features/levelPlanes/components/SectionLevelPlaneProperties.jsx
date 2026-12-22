import { Box, Typography } from "@mui/material";

import FieldAnnotationLabel from "Features/annotations/components/FieldAnnotationLabel";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import useBaseMap from "Features/baseMaps/hooks/useBaseMap";

import ButtonFitWallsToLevelPlanes from "./ButtonFitWallsToLevelPlanes";
import FieldLevelPlaneHeight from "./FieldLevelPlaneHeight";
import FieldLevelPlaneKind from "./FieldLevelPlaneKind";
import useLevelPlaneActions from "../hooks/useLevelPlaneActions";
import {
  LEVEL_PLANE_KIND_UNDERSIDE,
  getLevelPlaneHeight,
  getLevelPlaneKind,
  getLevelPlaneSlopePct,
} from "../utils/levelPlanePredicates";

// Properties of a level plane ("plan de niveau") — replaces the standard
// annotation properties, which are template-centric. Content: its name, its
// kind, its height, its slope and the fit of the walls.
export default function SectionLevelPlaneProperties({ annotation }) {
  // strings

  const kindS = "Type";
  const surfaceHelperS =
    "Surface : dessus d'un plancher. Le pied des murs situés dans le plan est calé dessus.";
  const undersideHelperS =
    "Sous-face : dessous d'une dalle. La tête des murs situés dans le plan est calée dessous.";
  const heightHelperS =
    "Hauteur du plan au-dessus du fond de plan (celle de son point le plus bas s'il est en pente).";
  const flatS = "Plan horizontal.";
  const slopeHelperS =
    "Pour mettre le plan en pente : commande « Ajouter une pente », puis réglez la ligne guide — ou dessinez-le incliné dans l'éditeur 3D.";
  const fitHelperS =
    "Cale les murs visibles du fond de plan dont les sommets sont dans ce plan. Les murs ne restent pas liés au plan : relancez le calage après une modification.";

  // data

  const actions = useLevelPlaneActions();
  const baseMap = useBaseMap({ id: annotation?.baseMapId });

  // helpers

  const kind = getLevelPlaneKind(annotation);
  const slopePct = getLevelPlaneSlopePct(annotation, baseMap?.getMeterByPx?.());
  const slopeS = `Pente : ${Math.round(slopePct * 100) / 100} %`;
  const captionSx = { display: "block", mt: 0.5 };

  // render

  return (
    <Box
      sx={{ width: 1, p: 1, gap: 1, display: "flex", flexDirection: "column" }}
    >
      <FieldAnnotationLabel annotation={annotation} />

      <WhiteSectionGeneric>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {kindS}
          </Typography>
          <FieldLevelPlaneKind
            plane={annotation}
            onChange={(next) => actions.commitKind(annotation, next)}
          />
        </Box>
        <Typography variant="caption" color="text.secondary" sx={captionSx}>
          {kind === LEVEL_PLANE_KIND_UNDERSIDE
            ? undersideHelperS
            : surfaceHelperS}
        </Typography>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <FieldLevelPlaneHeight
          value={getLevelPlaneHeight(annotation)}
          onCommit={(value) => actions.commitHeight(annotation, value)}
        />
        <Typography variant="caption" color="text.secondary" sx={captionSx}>
          {heightHelperS}
        </Typography>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <Typography variant="body2">{slopePct ? slopeS : flatS}</Typography>
        <Typography variant="caption" color="text.secondary" sx={captionSx}>
          {slopeHelperS}
        </Typography>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <ButtonFitWallsToLevelPlanes
          planeIds={[annotation.id]}
          baseMapId={annotation.baseMapId}
        />
        <Typography variant="caption" color="text.secondary" sx={captionSx}>
          {fitHelperS}
        </Typography>
      </WhiteSectionGeneric>
    </Box>
  );
}
