import { useDispatch, useSelector } from "react-redux";

import {
  BLANK_BASE_MAP_CLIPPING_BACK_M,
  BLANK_BASE_MAP_CLIPPING_FRONT_M,
  selectBlankBaseMapPlacement,
  setBlankBaseMapPlacementParams,
} from "../blankBaseMapPlacementSlice";

import {
  Box,
  Paper,
  Switch,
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
import RowNormalAxisToggle from "Features/threedDrawing/components/RowNormalAxisToggle";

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
// N normal axis, C clipping plane — handled by
// BlankBaseMapPlacementOverlayThreed) or picked here, and the shortcuts. The 3D preview follows every change.
// ---------------------------------------------------------------------------

export default function SectionBlankBaseMapPlacementHelper() {
  const dispatch = useDispatch();

  // strings

  const hintS =
    "Placez la page sur un plan, puis cliquez ou appuyez sur Espace pour créer le fond de plan";
  const sizeS = "Taille";
  const formatS = "Format";
  const scaleS = "Échelle";
  const clippingS = "Plan de coupe";
  const clippingTitleS = `Le fond de plan coupe la scène 3D : ${BLANK_BASE_MAP_CLIPPING_BACK_M} m derrière, ${BLANK_BASE_MAP_CLIPPING_FRONT_M} m devant`;

  // data

  const { size, format, scale, normalAxis, clipping } = useSelector(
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

  function handleClippingChange(e) {
    dispatch(setBlankBaseMapPlacementParams({ clipping: e.target.checked }));
    e.currentTarget?.blur?.();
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
        <RowNormalAxisToggle
          value={normalAxis}
          onChange={(axis) =>
            dispatch(setBlankBaseMapPlacementParams({ normalAxis: axis }))
          }
          titles={NORMAL_AXIS_TITLES}
        />
        <Box sx={ROW_SX} title={clippingTitleS}>
          <KeyChip>C</KeyChip>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {clippingS}
          </Typography>
          <Switch
            size="small"
            checked={Boolean(clipping)}
            onChange={handleClippingChange}
            inputProps={{ "aria-label": clippingS }}
          />
        </Box>
      </Paper>
    </SectionTransformToolHelper>
  );
}
