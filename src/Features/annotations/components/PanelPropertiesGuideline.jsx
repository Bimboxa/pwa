import { useState, useEffect } from "react";

import { useDispatch } from "react-redux";

import { setSubSelection } from "Features/selection/selectionSlice";

import {
  Box,
  Typography,
  IconButton,
  TextField,
  Menu,
  MenuItem,
  InputAdornment,
} from "@mui/material";
import {
  ArrowBack as Back,
  MoreVert as MoreActionsIcon,
} from "@mui/icons-material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import FieldGuideLineVariant from "Features/annotations/components/FieldGuideLineVariant";

import useSelectedGuideLineData from "Features/annotations/hooks/useSelectedGuideLineData";
import useApplyGuideLineSlope from "Features/annotations/hooks/useApplyGuideLineSlope";
import useDeleteGuideLine from "Features/annotations/hooks/useDeleteGuideLine";
import useUpdateGuideLine from "Features/annotations/hooks/useUpdateGuideLine";

import { getGuideLineVariantPatch } from "Features/annotations/utils/guideLineVariants";

export default function PanelPropertiesGuideline() {
  const dispatch = useDispatch();

  // data

  const {
    annotation,
    index,
    slopePct,
    guideLine,
    hasGuideLine,
    count,
    variant,
    isStairs,
    isSpan,
    stairsCount,
  } = useSelectedGuideLineData();
  const applySlope = useApplyGuideLineSlope();
  const deleteGuideLine = useDeleteGuideLine();
  const updateGuideLine = useUpdateGuideLine();

  // Iso-driven line: slope derived from the isoHeight edges it hangs on.
  const isIsoDriven = Boolean(guideLine?.isIsoDriven);
  const isSlopeInherited = Boolean(guideLine?.isSlopeInherited);

  // state

  // Display the slope with a single decimal (full precision lives in the DB).
  const round1 = (v) => Math.round((Number(v) || 0) * 10) / 10;

  const [value, setValue] = useState(String(round1(slopePct)));
  const [countValue, setCountValue] = useState(String(stairsCount));
  const [anchorEl, setAnchorEl] = useState(null);

  // keep the fields in sync when the underlying values change (e.g. undo)
  useEffect(() => {
    setValue(String(round1(Number.isFinite(slopePct) ? slopePct : 0)));
  }, [slopePct]);

  useEffect(() => {
    setCountValue(String(stairsCount));
  }, [stairsCount]);

  // handlers

  function handleBack() {
    dispatch(setSubSelection({ partId: null, partType: null }));
  }

  function commit() {
    const next = parseFloat(value);
    if (!Number.isFinite(next)) return;
    if (next === Number(slopePct)) return;
    applySlope(index, next);
  }

  function commitStairsCount() {
    const next = Math.max(1, Math.round(parseFloat(countValue)));
    if (!Number.isFinite(next)) {
      setCountValue(String(stairsCount));
      return;
    }
    if (next === stairsCount) {
      setCountValue(String(next));
      return;
    }
    updateGuideLine(index, { stairsCount: next });
  }

  function handleVariantChange(nextVariant) {
    updateGuideLine(
      index,
      getGuideLineVariantPatch(nextVariant, { stairsCount })
    );
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.target.blur();
    }
  }

  function handleDelete() {
    setAnchorEl(null);
    if (annotation?.id) deleteGuideLine({ annotationId: annotation.id, index });
    dispatch(setSubSelection({ partId: null, partType: null }));
  }

  // render - no selection

  if (!annotation || !hasGuideLine) {
    return (
      <Box sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Aucune ligne guide sélectionnée
        </Typography>
      </Box>
    );
  }

  // render

  return (
    <BoxFlexVStretch>
      <Box sx={{ display: "flex", alignItems: "center", p: 0.5, pl: 1 }}>
        <IconButton onClick={handleBack}>
          <Back />
        </IconButton>
        <Box sx={{ ml: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Sélection
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: "bold" }}>
            {count > 1 ? `Ligne guide ${index + 1}` : "Ligne guide"}
          </Typography>
        </Box>
        <IconButton
          sx={{ ml: "auto" }}
          onClick={(e) => setAnchorEl(e.currentTarget)}
        >
          <MoreActionsIcon />
        </IconButton>
        <Menu
          open={Boolean(anchorEl)}
          anchorEl={anchorEl}
          onClose={() => setAnchorEl(null)}
        >
          <MenuItem onClick={handleDelete}>Supprimer</MenuItem>
        </Menu>
      </Box>

      <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 2 }}>
        <FieldGuideLineVariant value={variant} onChange={handleVariantChange} />
        {isSpan ? null : isStairs ? (
          <TextField
            label="Nbre marches"
            type="number"
            size="small"
            value={countValue}
            onChange={(e) => setCountValue(e.target.value)}
            onBlur={commitStairsCount}
            onKeyDown={handleKeyDown}
            inputProps={{ min: 1, step: 1 }}
          />
        ) : (
          <TextField
            label="Pente"
            type="number"
            size="small"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commit}
            onKeyDown={handleKeyDown}
            disabled={isSlopeInherited}
            InputProps={{
              endAdornment: <InputAdornment position="end">%</InputAdornment>,
            }}
          />
        )}
        <Typography variant="caption" color="text.secondary">
          {isSpan
            ? "La ligne indique le sens de portée (d'une dalle par exemple) : le symbole de portée est dessiné en son milieu, le long du tracé. Elle n'a aucun effet sur les hauteurs."
            : isStairs
              ? "La volée est découpée en marches égales le long de la ligne guide. Les nez de marches sont dessinés perpendiculairement à la ligne, et ΔH répartit la hauteur totale sur les marches."
              : isSlopeInherited
                ? "Cette ligne prolonge la pente du tronçon voisin, à partir de la courbe de niveau dont elle part."
                : isIsoDriven
                  ? "La pente est déduite des hauteurs des deux courbes de niveau reliées par la ligne. La modifier change la hauteur de la courbe de niveau d'arrivée."
                  : "La hauteur de chaque sommet est interpolée le long de la ligne guide (lignes iso perpendiculaires). La surface et le périmètre sont recalculés en conséquence."}
        </Typography>
      </Box>
    </BoxFlexVStretch>
  );
}
