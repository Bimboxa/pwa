import { useEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSoloAnnotationTemplateId } from "../annotationsSlice";
import { setBaseMapsScanMode } from "Features/viewers/viewersSlice";

import useIsLandscape from "Features/layout/hooks/useIsLandscape";

import { Box, ButtonBase, IconButton, Paper, Typography } from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import VisibilityIcon from "@mui/icons-material/Visibility";

import useAnnotationTemplateSoloRows from "../hooks/useAnnotationTemplateSoloRows";
import { BASE_MAPS_SCAN_MODE } from "Features/baseMaps/constants/baseMapsScanMode";

// Solo bar: margin around it (the editor stays visible behind) and minimum
// height (it grows with a name on several lines).
const SOLO_BAR_MARGIN_PX = 8;
const SOLO_BAR_MIN_HEIGHT_PX = 56;
// The axes gizmo of the 3D editor sits under the bar: its bottom edge is
// published in this CSS variable (read by MainThreedEditor), unset while the
// bar is not shown.
export const SOLO_BAR_BOTTOM_CSS_VAR = "--phone-solo-bar-bottom";
// landscape: the commands dock is a column on the left of the editor
const SOLO_BAR_LANDSCAPE_LEFT_PX = 84;
// touch target of the buttons of the bar
const SOLO_BAR_BUTTON_SX = { width: 48, height: 48, flexShrink: 0 };

function ColorSwatch({ color, size = 18 }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 0.75,
        border: 1,
        borderColor: "divider",
        bgcolor: color ?? "action.disabled",
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// SheetAnnotationTemplatesSoloPhone — the « Gabarits » button of the phone
// dock in the 3D editor (consultation: nothing is drawn there, so the
// drawing panel PopperMapListings is not shown).
//
// - `open`: a sheet listing the templates of the scope that have annotations,
//   with their main quantity. A tap on a row SOLOES the template and closes
//   the sheet, so the model shows right away; a tap on the soloed row, or on
//   « Tout afficher », leaves the solo.
// - sheet closed and a template soloed: a bar across the top of the editor
//   (full width, with a margin) names it, steps to the previous / next
//   template and leaves the solo — the templates are browsed without
//   reopening the sheet; a tap on the name reopens it (`onOpen`).
//
// While a template is soloed from here, the 3D models of the « Scène 3D »
// base maps are hidden (scan mode NONE): an opaque model would cover the
// annotations the solo isolates. The previous mode is restored with the solo.
//
// Rendered by CommandsToolbarPhone, which owns the backdrop (a tap outside
// the sheet closes it).
// ---------------------------------------------------------------------------
export default function SheetAnnotationTemplatesSoloPhone({
  open,
  onOpen,
  onClose,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Gabarits";
  const showAllS = "Tout afficher";
  const emptyS = "Aucune annotation dans ce périmètre.";
  const hintS = "Touchez un gabarit pour l'isoler.";

  // data

  const isLandscape = useIsLandscape();
  const soloId = useSelector((s) => s.annotations.soloAnnotationTemplateId);
  const scanMode = useSelector((s) => s.viewers.baseMapsScanMode);
  // scan mode replaced by the solo ({ mode }), null while nothing is replaced
  const replacedScanModeRef = useRef(null);
  const rows = useAnnotationTemplateSoloRows({
    enabled: open || Boolean(soloId),
  });

  // state

  const [barEl, setBarEl] = useState(null);

  // helpers

  const soloIndex = rows?.findIndex((row) => row.id === soloId) ?? -1;
  const soloRow = soloIndex >= 0 ? rows[soloIndex] : null;

  // effects — the solo is over (from here or from anywhere else): the scan
  // mode it replaced is back

  useEffect(() => {
    if (soloId || !replacedScanModeRef.current) return;
    dispatch(setBaseMapsScanMode(replacedScanModeRef.current.mode));
    replacedScanModeRef.current = null;
  }, [soloId, dispatch]);

  // effects — publish the bottom edge of the solo bar

  useEffect(() => {
    if (!barEl) return undefined;
    const root = document.documentElement;
    const publish = () =>
      root.style.setProperty(
        SOLO_BAR_BOTTOM_CSS_VAR,
        `${barEl.offsetTop + barEl.offsetHeight}px`
      );
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(barEl);
    return () => {
      observer.disconnect();
      root.style.removeProperty(SOLO_BAR_BOTTOM_CSS_VAR);
    };
  }, [barEl]);

  // handlers

  function setSolo(templateId) {
    if (templateId && !replacedScanModeRef.current) {
      replacedScanModeRef.current = { mode: scanMode ?? null };
      dispatch(setBaseMapsScanMode(BASE_MAPS_SCAN_MODE.NONE));
    }
    dispatch(setSoloAnnotationTemplateId(templateId));
  }

  function handleRowClick(row) {
    setSolo(row.id === soloId ? null : row.id);
    onClose?.();
  }

  function handleShowAll() {
    setSolo(null);
    onClose?.();
  }

  function handleStep(delta) {
    if (!rows?.length || soloIndex < 0) return;
    const next = rows[(soloIndex + delta + rows.length) % rows.length];
    setSolo(next.id);
  }

  // render — solo bar (sheet closed)

  if (!open) {
    if (!soloRow) return null;
    return (
      <Paper
        ref={setBarEl}
        elevation={4}
        data-capture-hide
        sx={{
          position: "absolute",
          zIndex: 2,
          top: SOLO_BAR_MARGIN_PX,
          left: isLandscape ? SOLO_BAR_LANDSCAPE_LEFT_PX : SOLO_BAR_MARGIN_PX,
          right: SOLO_BAR_MARGIN_PX,
          minHeight: SOLO_BAR_MIN_HEIGHT_PX,
          px: 0.5,
          display: "flex",
          alignItems: "center",
          borderRadius: 3,
          userSelect: "none",
        }}
      >
        <IconButton
          onClick={() => handleStep(-1)}
          disabled={rows.length < 2}
          sx={SOLO_BAR_BUTTON_SX}
        >
          <ChevronLeftIcon />
        </IconButton>
        <ButtonBase
          onClick={() => onOpen?.()}
          sx={{
            flex: 1,
            minWidth: 0,
            alignSelf: "stretch",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 1.25,
            px: 0.5,
            py: 0.75,
            borderRadius: 2,
          }}
        >
          <ColorSwatch color={soloRow.color} size={18} />
          <Box sx={{ minWidth: 0, textAlign: "left" }}>
            {/* the whole name, on several lines */}
            <Typography
              sx={{
                fontSize: 14,
                fontWeight: 600,
                lineHeight: "18px",
                overflowWrap: "anywhere",
              }}
            >
              {soloRow.label}
            </Typography>
            <Typography
              noWrap
              color="text.secondary"
              sx={{ fontSize: 12, lineHeight: "16px" }}
            >
              {`${soloRow.qtyLabel} · ${soloIndex + 1}/${rows.length}`}
            </Typography>
          </Box>
        </ButtonBase>
        <IconButton
          onClick={() => handleStep(1)}
          disabled={rows.length < 2}
          sx={SOLO_BAR_BUTTON_SX}
        >
          <ChevronRightIcon />
        </IconButton>
        <IconButton onClick={handleShowAll} sx={SOLO_BAR_BUTTON_SX}>
          <CloseIcon />
        </IconButton>
      </Paper>
    );
  }

  // render — sheet

  return (
    <Paper
      elevation={4}
      data-capture-hide
      sx={{
        position: "fixed",
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        ...(isLandscape
          ? {
              top: 0,
              right: 0,
              bottom: 0,
              width: "min(380px, 58vw)",
              borderRadius: "20px 0 0 20px",
              pr: "env(safe-area-inset-right)",
            }
          : {
              left: 0,
              right: 0,
              bottom: 0,
              maxHeight: "60%",
              borderRadius: "20px 20px 0 0",
              pb: "env(safe-area-inset-bottom)",
            }),
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 2,
          pr: 0.5,
          py: 0.5,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }}>{titleS}</Typography>
          <Typography variant="caption" color="text.secondary">
            {hintS}
          </Typography>
        </Box>
        {soloId && (
          <ButtonBase
            onClick={handleShowAll}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              px: 1.25,
              py: 0.75,
              borderRadius: 2,
              color: "secondary.main",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <VisibilityIcon sx={{ fontSize: 18 }} />
            {showAllS}
          </ButtonBase>
        )}
        <IconButton onClick={() => onClose?.()}>
          <CloseIcon />
        </IconButton>
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", py: 0.5 }}>
        {rows?.length === 0 && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ px: 2, py: 3, textAlign: "center" }}
          >
            {emptyS}
          </Typography>
        )}
        {rows?.map((row, index) => {
          const isSolo = row.id === soloId;
          const showGroup =
            row.groupLabel && row.groupLabel !== rows[index - 1]?.groupLabel;
          return (
            <Box key={row.id}>
              {showGroup && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    display: "block",
                    px: 2,
                    pt: 1,
                    fontWeight: 600,
                    textTransform: "uppercase",
                  }}
                >
                  {row.groupLabel}
                </Typography>
              )}
              <ButtonBase
                onClick={() => handleRowClick(row)}
                aria-pressed={isSolo}
                sx={{
                  width: 1,
                  minHeight: 48,
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                  px: 2,
                  py: 0.75,
                  textAlign: "left",
                  bgcolor: isSolo ? "action.selected" : "transparent",
                  // another template is soloed: this one is out of the scene
                  opacity: soloId && !isSolo ? 0.55 : 1,
                }}
              >
                <ColorSwatch color={row.color} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{ fontWeight: isSolo ? 700 : 500 }}
                  >
                    {row.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {`${row.count} ${row.count > 1 ? "annotations" : "annotation"}`}
                  </Typography>
                </Box>
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ flexShrink: 0, fontWeight: 600 }}
                >
                  {row.qtyLabel}
                </Typography>
              </ButtonBase>
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
}
