import { useCallback, useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import {
  selectShortcutCommandKeys,
  setCommandsDialogOpen,
} from "../commandsToolbarSlice";
import {
  selectPopperHidden,
  setPopperHidden,
} from "Features/popperMapListings/popperMapListingsSlice";

import useIsLandscape from "Features/layout/hooks/useIsLandscape";

import { Box, ButtonBase, Paper, Typography } from "@mui/material";
import { ListAlt, MoreHoriz } from "@mui/icons-material";

import CommandMenuContext from "./CommandMenuContext";
import CommandSlot from "./CommandSlot";
import DialogCreateAnnotationTemplateFromCommand from "../commands/createAnnotationTemplate/DialogCreateAnnotationTemplateFromCommand";
import DialogCreateBusinessObjectFromCommand from "../commands/createBusinessObject/DialogCreateBusinessObjectFromCommand";
import MenuCommandShortcuts from "./MenuCommandShortcuts";
import SheetCommandsPhone from "./SheetCommandsPhone";
import SheetAnnotationTemplatesSoloPhone from "Features/annotations/components/SheetAnnotationTemplatesSoloPhone";
import ToolbarDrawingTouch from "Features/mapEditor/components/ToolbarDrawingTouch";
import { COMMANDS_BY_KEY } from "../commands";
import getToolbarLayout, {
  getLayoutCommandKeys,
} from "../constants/toolbarLayout";
import {
  PHONE_DOCK_DEFAULT_KEYS,
  PHONE_DOCK_SLOTS,
} from "../constants/phoneDock";
import { DRAWING_COMMAND, hasCommandTag } from "../constants/commandTags";
import useCommandsContext from "../hooks/useCommandsContext";
import toSlotItem from "../utils/toSlotItem";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import {
  clearCommandsRuntime,
  setCommandsRuntime,
} from "../services/commandsRuntimeRegistry";

const DOCK_MARGIN = 10; // px, from the edge of the editors area
const DOCK_BUTTON_SIZE = 56; // px
// portrait: the drawing bar sits above ToolbarDrawingDraft (bottom of the
// editors area)
const DRAWING_BAR_BOTTOM = 76; // px

function DockButton({ label, icon, active, disabled, onClick, buttonRef }) {
  return (
    <ButtonBase
      ref={buttonRef}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      sx={{
        width: DOCK_BUTTON_SIZE,
        height: DOCK_BUTTON_SIZE,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "2px",
        borderRadius: 3,
        color: active ? "secondary.contrastText" : "text.secondary",
        bgcolor: active ? "secondary.main" : "transparent",
        opacity: disabled ? 0.35 : 1,
        "& .MuiSvgIcon-root": { fontSize: 22 },
      }}
    >
      <Box
        sx={{
          height: 24,
          display: "flex",
          alignItems: "center",
          color: active ? "inherit" : "secondary.main",
        }}
      >
        {icon}
      </Box>
      <Typography
        noWrap
        sx={{
          maxWidth: DOCK_BUTTON_SIZE - 6,
          fontSize: 10,
          lineHeight: "12px",
          fontWeight: 600,
        }}
      >
        {label}
      </Typography>
    </ButtonBase>
  );
}

// ---------------------------------------------------------------------------
// CommandsToolbarPhone — the commands of the editors on a phone, in place of
// CommandsToolbar (rendered by SectionViewer inside the editors area):
// - a floating dock: the « Gabarits » toggle — the annotations panel in 2D
//   (PopperMapListings, where a template is armed to draw), the templates
//   solo sheet in 3D (SheetAnnotationTemplatesSoloPhone: consultation) —, the
//   pinned commands and
//   « Plus », which opens every command of the module (SheetCommandsPhone).
//   A row at the bottom in portrait, a column on the left in landscape (the
//   height is the scarce dimension there);
// - the drawing bar (ToolbarDrawingTouch: leave / remove the last point /
//   validate) while a drawing tool is on;
// - the long-press shortcuts menu of the editors (MenuCommandShortcuts).
// Like CommandsToolbar it owns ctx / deps and publishes them
// (commandsRuntimeRegistry). No hotkeys: a phone has no keyboard.
// ---------------------------------------------------------------------------
export default function CommandsToolbarPhone() {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const templatesS = "Gabarits";
  const moreS = "Plus";

  // data

  const isLandscape = useIsLandscape();
  const shortcutKeys = useSelector(selectShortcutCommandKeys);
  const popperHidden = useSelector(selectPopperHidden);
  // Capture tool: its options band takes the place of the dock.
  const captureToolActive = useSelector((s) => s.mapEditor.captureToolActive);
  const { ctx } = useCommandsContext({ enabled: true });

  // state

  // anchor of the popup commands fired from the dock / the sheet
  const [anchorEl, setAnchorEl] = useState(null);

  // helpers

  const deps = useMemo(
    () => ({ dispatch, store, getThreedEditor: getActiveThreedEditor }),
    [dispatch, store]
  );

  const [runtimeOwner] = useState(() => ({}));
  useEffect(() => {
    setCommandsRuntime({ ctx, deps, owner: runtimeOwner });
  }, [ctx, deps, runtimeOwner]);
  useEffect(() => () => clearCommandsRuntime(runtimeOwner), [runtimeOwner]);

  // The annotations panel covers most of a phone screen: closed by default,
  // and closed again as soon as a drawing tool is armed from it.
  useEffect(() => {
    dispatch(setPopperHidden(true));
  }, [dispatch]);
  const isDrawing = Boolean(ctx.enabledDrawingMode);
  useEffect(() => {
    if (isDrawing) dispatch(setPopperHidden(true));
  }, [dispatch, isDrawing]);

  const renderItem = useCallback(
    ({ commandKey, label, icon, enabled, active, onClick }) => (
      <DockButton
        key={commandKey}
        // « Dessiner — Surface » → « Surface »: the dock has room for one word
        label={label?.split(" — ").pop()}
        icon={icon}
        active={active}
        disabled={!enabled}
        onClick={onClick}
      />
    ),
    []
  );

  const menuCtx = useMemo(
    () => ({ variant: "menu", anchorEl, accentIcons: true, renderItem }),
    [anchorEl, renderItem]
  );

  const layout = getToolbarLayout(ctx.viewerKey);
  const layoutKeys = new Set(getLayoutCommandKeys(layout));
  const dockItems = [...new Set([...shortcutKeys, ...PHONE_DOCK_DEFAULT_KEYS])]
    .filter((key) => layoutKeys.has(key))
    .map((key) => COMMANDS_BY_KEY[key])
    .filter(Boolean)
    // 3D on a phone is for consultation: no drawing command there
    .filter(
      (command) =>
        !(ctx.isThreedEditor && hasCommandTag(command, DRAWING_COMMAND))
    )
    .map((command) => toSlotItem(command, ctx, deps))
    .filter((item) => !item.state?.hidden)
    .slice(0, PHONE_DOCK_SLOTS);

  // render

  const panelShown = !popperHidden;

  return (
    <>
      {/* The annotations panel is a sheet on a phone (PopperMapListings, or
          the templates solo sheet in 3D): a tap outside closes it */}
      {panelShown && (
        <Box
          data-capture-hide
          onClick={() => dispatch(setPopperHidden(true))}
          sx={{
            position: "fixed",
            inset: 0,
            zIndex: 3,
            bgcolor: "rgba(0, 0, 0, 0.3)",
          }}
        />
      )}
      <Box
        data-capture-hide
        sx={{
          position: "absolute",
          zIndex: 2,
          pointerEvents: "none",
          display: "flex",
          alignItems: "center",
          gap: 1,
          ...(isLandscape
            ? {
                top: 0,
                bottom: 0,
                left: DOCK_MARGIN,
                flexDirection: "row",
              }
            : {
                left: 0,
                right: 0,
                bottom: isDrawing ? DRAWING_BAR_BOTTOM : DOCK_MARGIN,
                flexDirection: "column-reverse",
              }),
        }}
      >
        {/* a drawing in progress: only its bar, the dock is back afterwards */}
        <Paper
          elevation={4}
          sx={{
            display: isDrawing || captureToolActive ? "none" : "flex",
            flexDirection: isLandscape ? "column" : "row",
            alignItems: "center",
            gap: "2px",
            p: 0.5,
            borderRadius: 4,
            maxWidth: 1,
            maxHeight: 1,
            overflow: "auto",
            pointerEvents: "auto",
            userSelect: "none",
          }}
        >
          <DockButton
            label={templatesS}
            icon={<ListAlt />}
            active={panelShown}
            onClick={() => dispatch(setPopperHidden(panelShown))}
          />
          <CommandMenuContext.Provider value={menuCtx}>
            {dockItems.map((item) => (
              <CommandSlot key={item.key} item={item} ctx={ctx} deps={deps} />
            ))}
          </CommandMenuContext.Provider>
          <DockButton
            buttonRef={setAnchorEl}
            label={moreS}
            icon={<MoreHoriz />}
            onClick={() => dispatch(setCommandsDialogOpen(true))}
          />
        </Paper>
        <ToolbarDrawingTouch vertical={isLandscape} />
      </Box>
      {ctx.isThreedEditor && (
        <SheetAnnotationTemplatesSoloPhone
          open={panelShown}
          onOpen={() => dispatch(setPopperHidden(false))}
          onClose={() => dispatch(setPopperHidden(true))}
        />
      )}
      <MenuCommandShortcuts ctx={ctx} deps={deps} />
      <SheetCommandsPhone ctx={ctx} deps={deps} anchorEl={anchorEl} />
      <DialogCreateAnnotationTemplateFromCommand />
      <DialogCreateBusinessObjectFromCommand />
    </>
  );
}
