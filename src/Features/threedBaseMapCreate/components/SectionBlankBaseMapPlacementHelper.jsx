import { useDispatch, useSelector } from "react-redux";

import {
  NORMAL_AXES,
  selectBlankBaseMapPlacement,
  setBlankBaseMapPlacementParams,
} from "../blankBaseMapPlacementSlice";

import {
  Box,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import {
  CropLandscape as LandscapeIcon,
  CropPortrait as PortraitIcon,
  CropSquare as SquareIcon,
} from "@mui/icons-material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import KeyChip from "Features/annotations/components/KeyChip";

import {
  FORMATS,
  SCALES,
  SIZES,
} from "Features/baseMaps/utils/getBlankBaseMapGeometry";

const SHORTCUTS = [
  { key: "Clic", label: "Créer le fond de plan" },
  { key: "Espace", label: "Créer le fond de plan" },
  { key: "Esc", label: "Annuler" },
];

const FORMAT_ICONS = {
  paysage: LandscapeIcon,
  carre: SquareIcon,
  portrait: PortraitIcon,
};
const FORMAT_LABELS = {
  paysage: "Paysage",
  carre: "Carré",
  portrait: "Portrait",
};
const NORMAL_AXIS_LABELS = { AUTO: "Auto", X: "X", Y: "Y", Z: "Z" };
const NORMAL_AXIS_TITLES = {
  AUTO: "Plan détecté sous la souris",
  X: "Page verticale, normale à l'axe X",
  Y: "Page verticale, normale à l'axe Y",
  Z: "Page à plat, normale à l'axe Z",
};

const ROW_SX = {
  display: "flex",
  alignItems: "center",
  gap: 1,
  minHeight: 36,
};
const TOGGLE_SX = { textTransform: "none", px: 1, py: 0.25 };

// ---------------------------------------------------------------------------
// SectionBlankBaseMapPlacementHelper — drawing-helper body of « Ajouter un
// fond de plan (page blanche) » (3D editor, see blankBaseMapPlacementSlice):
// the page parameters, each one cycled by its key (T size, F format, E scale,
// N normal axis — handled by BlankBaseMapPlacementOverlayThreed) or picked
// here, and the shortcuts. The 3D preview follows every change.
// ---------------------------------------------------------------------------

export default function SectionBlankBaseMapPlacementHelper() {
  const dispatch = useDispatch();

  // strings

  const hintS =
    "Placez la page sur un plan, puis cliquez ou appuyez sur Espace pour créer le fond de plan";
  const sizeS = "Taille";
  const formatS = "Format";
  const scaleS = "Échelle";
  const normalS = "Axe normal";

  // data

  const { size, format, scale, normalAxis } = useSelector(
    selectBlankBaseMapPlacement
  );

  // handlers

  // The 3D key handler ignores a focused control's keys: a toggle gives the
  // keyboard back to the 3D view (Space then validates there).
  function handleToggle(key) {
    return (e, value) => {
      if (value === null || value === undefined) return;
      dispatch(setBlankBaseMapPlacementParams({ [key]: value }));
      e.currentTarget?.blur?.();
    };
  }

  // helpers

  const rows = [
    {
      keyCap: "T",
      label: sizeS,
      param: "size",
      value: size,
      options: SIZES.map((s) => ({ value: s, content: s })),
    },
    {
      keyCap: "F",
      label: formatS,
      param: "format",
      value: format,
      options: FORMATS.map((f) => {
        const Icon = FORMAT_ICONS[f];
        return {
          value: f,
          title: FORMAT_LABELS[f],
          content: <Icon fontSize="small" />,
        };
      }),
    },
    {
      keyCap: "E",
      label: scaleS,
      param: "scale",
      value: scale,
      options: SCALES.map((s) => ({ value: s, content: `1:${s}` })),
    },
    {
      keyCap: "N",
      label: normalS,
      param: "normalAxis",
      value: normalAxis,
      options: NORMAL_AXES.map((axis) => ({
        value: axis,
        title: NORMAL_AXIS_TITLES[axis],
        content: NORMAL_AXIS_LABELS[axis],
      })),
    },
  ];

  // render

  return (
    <SectionTransformToolHelper hint={hintS} shortcuts={SHORTCUTS}>
      <Paper
        variant="outlined"
        sx={{
          px: 1,
          py: 0.75,
          borderRadius: 1,
          bgcolor: "background.paper",
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
          minWidth: 320,
        }}
      >
        {rows.map((row) => (
          <Box key={row.param} sx={ROW_SX}>
            <KeyChip>{row.keyCap}</KeyChip>
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
              {row.label}
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={row.value}
              onChange={handleToggle(row.param)}
            >
              {row.options.map((option) => (
                <ToggleButton
                  key={option.value}
                  value={option.value}
                  title={option.title}
                  aria-label={option.title}
                  sx={TOGGLE_SX}
                >
                  {option.content}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        ))}
      </Paper>
    </SectionTransformToolHelper>
  );
}
