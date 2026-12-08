import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setScaleFigureEnabled,
  setScaleFigureKey,
  setScaleFigureSectionViewVisible,
} from "Features/scaleFigure/scaleFigureSlice";

import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";

import {
  Box,
  ButtonBase,
  IconButton,
  Popover,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CenterFocusStrongIcon from "@mui/icons-material/CenterFocusStrong";

import CommandButton from "../../components/CommandButton";
import { useCommandMenu } from "../../components/CommandMenuContext";

import useScaleFigures, {
  useScaleFigureName,
} from "Features/scaleFigure/hooks/useScaleFigures";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

// Button of « Personnage »: the toggle itself, plus — in the toolbar row — a
// small arrow opening the outfits of the character (one name for all, set in
// the configuration), laid out side by side. Picking an outfit also shows the
// character; in the 3D editor the header carries a focus button zooming the
// camera on it. Below the outfits, a switch shows / hides the section view of
// the 2D editor (PopperScaleFigureSectionView). In a menu (right-click shortcuts) only the toggle is offered.
export default function ButtonToggleScaleFigure({
  command,
  state,
  hotkeyLabel,
}) {
  const dispatch = useDispatch();
  const menu = useCommandMenu();
  const isMenu = menu?.variant === "menu";

  // strings

  const pickS = "Choisir le personnage";
  const focusS = "Zoomer sur le personnage";
  const sectionViewS = "Vue en coupe (2D)";

  // data

  const figures = useScaleFigures();
  const figureName = useScaleFigureName();
  const isThreed = useSelector(selectEffectiveViewerKey) === "THREED";
  const figureEnabled = useSelector((s) => s.scaleFigure.enabled);
  const figureKey = useSelector((s) => s.scaleFigure.figureKey);
  const sectionViewVisible = useSelector(
    (s) => s.scaleFigure.sectionViewVisible
  );

  // state

  const [rootEl, setRootEl] = useState(null);
  const [open, setOpen] = useState(false);

  // helpers

  const figure = figures.find((f) => f.key === figureKey) ?? figures[0] ?? null;
  const finalState = state.enabled
    ? { ...state, active: figureEnabled }
    : state;
  const label = figureEnabled
    ? `${command.label} — ${figureName}`
    : command.label;
  const showFocus = isThreed && figureEnabled && Boolean(figure);

  // handlers

  function handleToggle() {
    dispatch(setScaleFigureEnabled(!figureEnabled));
  }

  function handleSectionViewChange(event) {
    dispatch(setScaleFigureSectionViewVisible(event.target.checked));
  }

  function handlePick(key) {
    dispatch(setScaleFigureKey(key));
    dispatch(setScaleFigureEnabled(true));
    setOpen(false);
  }

  function handleFocus() {
    getActiveThreedEditor()?.fitToScaleFigure?.();
    setOpen(false);
  }

  // render

  const button = (
    <CommandButton
      commandKey={command.key}
      label={isMenu ? command.label : label}
      Icon={command.Icon}
      hotkeyLabel={hotkeyLabel}
      state={finalState}
      onClick={handleToggle}
    />
  );

  if (isMenu) return button;

  return (
    <Box
      ref={setRootEl}
      sx={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
    >
      {button}
      <Tooltip title={pickS} enterDelay={400}>
        <span>
          <IconButton
            size="small"
            onClick={() => setOpen(true)}
            disabled={!state.enabled}
            sx={{
              p: 0,
              width: 14,
              height: 30,
              borderRadius: "4px",
              color: open ? "secondary.main" : "text.disabled",
              "& .MuiSvgIcon-root": { fontSize: 16 },
            }}
          >
            <ArrowDropDownIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Popover
        open={open}
        anchorEl={rootEl}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            pl: 2,
            pr: 1,
            pt: 1,
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", lineHeight: 1.2 }}
            >
              {pickS}
            </Typography>
            <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
              {figureName}
            </Typography>
          </Box>
          {showFocus && (
            <Tooltip title={focusS}>
              <IconButton size="small" onClick={handleFocus}>
                <CenterFocusStrongIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
        <Box sx={{ display: "flex", flexDirection: "row", gap: 1, p: 1.5 }}>
          {figures.map((item) => {
            const selected = item.key === figure?.key;
            return (
              <ButtonBase
                key={item.key}
                onClick={() => handlePick(item.key)}
                sx={{
                  p: 1,
                  borderRadius: 2,
                  bgcolor: selected ? "action.selected" : "transparent",
                  outline: (theme) =>
                    selected
                      ? `2px solid ${theme.palette.secondary.main}`
                      : "2px solid transparent",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Box
                  component="img"
                  src={item.imageUrl}
                  alt=""
                  sx={{ width: 40, height: 96, objectFit: "contain" }}
                />
              </ButtonBase>
            );
          })}
        </Box>
        <Box
          component="label"
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            pl: 2,
            pr: 1,
            pb: 1,
            cursor: "pointer",
          }}
        >
          <Typography variant="body2">{sectionViewS}</Typography>
          <Switch
            size="small"
            checked={sectionViewVisible}
            onChange={handleSectionViewChange}
          />
        </Box>
      </Popover>
    </Box>
  );
}
