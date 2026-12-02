import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setScaleFigureEnabled,
  setScaleFigureKey,
} from "Features/scaleFigure/scaleFigureSlice";

import {
  Box,
  IconButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Popover,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CenterFocusStrongIcon from "@mui/icons-material/CenterFocusStrong";

import CommandButton from "../../components/CommandButton";
import { useCommandMenu } from "../../components/CommandMenuContext";

import useScaleFigures from "Features/scaleFigure/hooks/useScaleFigures";

import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";

// Button of « Personnage »: the toggle itself, plus — in the toolbar row — a
// small arrow opening the list of the characters of the configuration.
// Picking a character also shows it; the row of the shown character carries
// a focus button zooming the 3D camera on it. In a menu (right-click shortcuts) only
// the toggle is offered.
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

  // data

  const figures = useScaleFigures();
  const figureEnabled = useSelector((s) => s.scaleFigure.enabled);
  const figureKey = useSelector((s) => s.scaleFigure.figureKey);

  // state

  const [rootEl, setRootEl] = useState(null);
  const [open, setOpen] = useState(false);

  // helpers

  const figure = figures.find((f) => f.key === figureKey) ?? figures[0] ?? null;
  const finalState = state.enabled
    ? { ...state, active: figureEnabled }
    : state;
  const label =
    figureEnabled && figure?.label
      ? `${command.label} — ${figure.label}`
      : command.label;

  // handlers

  function handleToggle() {
    dispatch(setScaleFigureEnabled(!figureEnabled));
  }

  function handlePick(key) {
    dispatch(setScaleFigureKey(key));
    dispatch(setScaleFigureEnabled(true));
    setOpen(false);
  }

  function handleFocus(e) {
    e.stopPropagation();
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
              ml: "-6px",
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
        slotProps={{ paper: { sx: { width: 240 } } }}
      >
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", px: 2, pt: 1.5, pb: 0.5 }}
        >
          {pickS}
        </Typography>
        <MenuList dense disablePadding sx={{ pb: 0.5 }}>
          {figures.map((item) => (
            <MenuItem
              key={item.key}
              selected={item.key === figure?.key}
              onClick={() => handlePick(item.key)}
            >
              <ListItemIcon sx={{ minWidth: 36 }}>
                <Box
                  component="img"
                  src={item.imageUrl}
                  alt=""
                  sx={{ width: 24, height: 48, objectFit: "contain" }}
                />
              </ListItemIcon>
              <ListItemText
                primary={item.label ?? item.key}
                slotProps={{ primary: { variant: "body2" } }}
              />
              {figureEnabled && item.key === figure?.key && (
                <Tooltip title={focusS} placement="right">
                  <IconButton
                    size="small"
                    onClick={handleFocus}
                    onMouseDown={(e) => e.stopPropagation()}
                    sx={{ ml: 0.5 }}
                  >
                    <CenterFocusStrongIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </MenuItem>
          ))}
        </MenuList>
      </Popover>
    </Box>
  );
}
