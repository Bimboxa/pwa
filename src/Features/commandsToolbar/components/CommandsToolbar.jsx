import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { Box, Divider, Paper } from "@mui/material";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";

import {
  selectCommandsToolbarButtonSize,
  selectCommandsToolbarLastUsedByGroup,
  selectCommandsToolbarPosition,
  selectHideDisabledCommands,
  setCommandsToolbarLastUsed,
} from "../commandsToolbarSlice";

import ButtonOpenCommandsDialog from "./ButtonOpenCommandsDialog";
import ButtonToggleTemplatesPopper from "./ButtonToggleTemplatesPopper";
import CommandGroupButton from "./CommandGroupButton";
import CommandSlot from "./CommandSlot";
import DialogCommands from "./DialogCommands";
import DialogCreateAnnotationTemplateFromCommand from "../commands/createAnnotationTemplate/DialogCreateAnnotationTemplateFromCommand";
import DialogCreateBusinessObjectFromCommand from "../commands/createBusinessObject/DialogCreateBusinessObjectFromCommand";
import DialogsAnnotationGroupsFromCommand from "../commands/addAnnotationGroup/DialogsAnnotationGroupsFromCommand";
import PopoverManageLevelPlanesFromCommand from "../commands/manageLevelPlanes/PopoverManageLevelPlanesFromCommand";
import MenuCommandShortcuts from "./MenuCommandShortcuts";
import { COMMANDS_BY_KEY } from "../commands";
import { getCommandButtonSizeVars } from "../constants/commandButtonSizes";
import getToolbarLayout, {
  CREATE_ANNOTATION_TEMPLATE_KEY,
  CREATE_BUSINESS_OBJECT_KEY,
  SMALL_SCREEN_LAYOUT,
} from "../constants/toolbarLayout";
import useCommandsContext from "../hooks/useCommandsContext";
import useCommandsDeps from "../hooks/useCommandsDeps";
import useCommandsHotkeys from "../hooks/useCommandsHotkeys";
import useToolbarDockDrag from "../hooks/useToolbarDockDrag";
import isCommandShown from "../utils/isCommandShown";
import toSlotItem from "../utils/toSlotItem";
import {
  clearCommandsRuntime,
  setCommandsRuntime,
} from "../services/commandsRuntimeRegistry";

// Floating toolbar: wraps on several lines up to this width.
const FLOATING_MAX_WIDTH = 640;

// ---------------------------------------------------------------------------
// CommandsToolbar — the single toolbar gathering every annotation command of
// the 2D map editor and the 3D editor (one button + tooltip per command,
// irrelevant commands hidden — `hideDisabledCommands`, the default — or kept
// disabled when that option of the « Commandes » dialog is off; with the
// option on and annotations selected, only the commands tagged
// `usesSelection`).
// Rendered once by SectionViewer
// over / beside the editors area:
// - docked (TOP / BOTTOM / LEFT): in-flow strip reserving its space, the
//   editors shrink (SketchUp-like); LEFT is a column wrapping into columns;
// - FLOATING: absolute layer inside the editors area, dragged by its grip,
//   wrapping on several lines; released near an edge it docks there.
// Groups of constants/toolbarLayout.js and commands with variants render as
// split buttons (CommandGroupButton). The buttons come in three sizes
// (`buttonSize`, constants/commandButtonSizes.js), chosen in the « Commandes »
// dialog. The first button toggles the templates
// popper (ButtonToggleTemplatesPopper), « Nouveau gabarit » right next to it.
// The last button opens the « Commandes »
// dialog; the toolbar also renders the right-click shortcuts menu of the
// editors (MenuCommandShortcuts), the only place owning ctx / deps — which it
// publishes (commandsRuntimeRegistry) for the « Commande » block of an info.
// `smallScreen` (compact layout of a narrow window): only the move / rotate /
// hide commands, buttons AND hotkeys — no « Commandes » dialog, no right-click
// shortcuts menu.
// Scope without any base map (`ctx.hasNoBaseMap`): nothing is rendered — the
// "no base map" hint of the editors is the only way forward — but the hotkeys
// stay (« F » = blank page in the 3D editor).
// ---------------------------------------------------------------------------
export default function CommandsToolbar({
  dock,
  containerRef,
  smallScreen = false,
}) {
  const dispatch = useDispatch();

  // data

  const position = useSelector(selectCommandsToolbarPosition);
  const lastUsedByGroup = useSelector(selectCommandsToolbarLastUsedByGroup);
  const hideDisabledCommands = useSelector(selectHideDisabledCommands);
  const buttonSize = useSelector(selectCommandsToolbarButtonSize);
  const { ctx, ctxRef } = useCommandsContext({ enabled: true });

  // state

  const toolbarRef = useRef(null);
  const { handleGripMouseDown, livePosition, isDragging, snapDock } =
    useToolbarDockDrag({ dock, position, containerRef, toolbarRef });

  // helpers

  const deps = useCommandsDeps();

  // ctx / deps published for the commands fired from outside the toolbar
  // (« Commande » block of an info — services/commandsRuntimeRegistry).
  const [runtimeOwner] = useState(() => ({}));
  useEffect(() => {
    setCommandsRuntime({ ctx, deps, owner: runtimeOwner });
  }, [ctx, deps, runtimeOwner]);
  useEffect(() => () => clearCommandsRuntime(runtimeOwner), [runtimeOwner]);

  useCommandsHotkeys({
    ctxRef,
    deps,
    enabled: true,
    commandKeys: smallScreen ? SMALL_SCREEN_LAYOUT : undefined,
  });

  const handleGroupItemClick = useCallback(
    (groupKey) => (commandKey) =>
      dispatch(setCommandsToolbarLastUsed({ groupKey, commandKey })),
    [dispatch]
  );

  const isVertical = dock === "LEFT";
  const isFloating = dock === "FLOATING";

  // « Masquer les commandes désactivées » on: only the commands available in
  // the context, and only the `usesSelection` ones while annotations are
  // selected; off: everything. An armed command stays visible so it can be
  // toggled off (utils/isCommandShown).
  function isVisible(item) {
    return isCommandShown(item, ctx, { hideDisabledCommands });
  }

  // render

  function renderDivider(key) {
    return (
      <Divider
        key={key}
        orientation={isVertical ? "horizontal" : "vertical"}
        flexItem
        sx={isVertical ? { my: 0.5, mx: 0.5 } : { mx: 0.5, my: 0.5 }}
      />
    );
  }

  function renderEntry(entry, index) {
    if (entry?.type === "divider") return renderDivider(`divider-${index}`);

    if (entry?.type === "group") {
      const items = entry.commandKeys
        .map((key) => COMMANDS_BY_KEY[key])
        .filter(Boolean)
        .map((command) => toSlotItem(command, ctx, deps))
        .filter(isVisible);
      if (items.length === 0) return null;
      const lastUsedKey = lastUsedByGroup[entry.key];
      const primaryItem =
        items.find((item) => item.key === lastUsedKey) ?? items[0];
      return (
        <CommandGroupButton
          key={entry.key}
          label={entry.label}
          items={items}
          primaryItem={primaryItem}
          ctx={ctx}
          deps={deps}
          onItemClick={handleGroupItemClick(entry.key)}
        />
      );
    }

    const command = COMMANDS_BY_KEY[entry];
    if (!command) return null;
    const item = toSlotItem(command, ctx, deps);
    if (!isVisible(item)) return null;

    if (command.variants) {
      const activeVariant = command.getActiveVariant?.(ctx) ?? null;
      const variantItems = (command.variants(ctx) ?? []).map((variant) => ({
        key: variant.key,
        label: variant.label,
        Icon: variant.Icon,
        icon: variant.icon,
        state: {
          ...item.state,
          active: Boolean(
            item.state.active && activeVariant?.key === variant.key
          ),
        },
        run: () => command.run?.(ctx, deps, variant.key),
      }));
      const primaryItem = {
        ...item,
        Icon: activeVariant?.Icon ?? command.Icon,
        icon: activeVariant?.Icon ? undefined : activeVariant?.icon,
        label: activeVariant
          ? `${command.label} — ${activeVariant.label}`
          : command.label,
      };
      return (
        <CommandGroupButton
          key={command.key}
          label={command.label}
          items={variantItems}
          primaryItem={primaryItem}
          ctx={ctx}
          deps={deps}
        />
      );
    }

    return <CommandSlot key={command.key} item={item} ctx={ctx} deps={deps} />;
  }

  // Layout entries, without the dividers left orphan by the hidden commands
  // (leading, doubled or trailing — the « Commandes » button brings its own).
  function renderEntries() {
    const layout = getToolbarLayout(ctx.viewerKey, { smallScreen });
    const nodes = [];
    let pendingDivider = null;
    layout.forEach((entry, index) => {
      const node = renderEntry(entry, index);
      if (!node) return;
      if (entry?.type === "divider") {
        if (nodes.length > 0) pendingDivider = node;
        return;
      }
      if (pendingDivider) nodes.push(pendingDivider);
      pendingDivider = null;
      nodes.push(node);
    });
    return nodes;
  }

  if (ctx.hasNoBaseMap) return null;

  const entryNodes = renderEntries();
  // « Nouveau gabarit » (« Nouvel objet » in the business-objects modules)
  // leads the row: it sits right next to the templates popper toggle,
  // without the divider that otherwise follows the toggle.
  const startsWithCreateTemplate = [
    CREATE_ANNOTATION_TEMPLATE_KEY,
    CREATE_BUSINESS_OBJECT_KEY,
  ].includes(entryNodes[0]?.key);

  const grip = (
    <Box
      onMouseDown={handleGripMouseDown}
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: isDragging ? "grabbing" : "grab",
        color: "text.disabled",
        px: isVertical ? 0 : 0.25,
        py: isVertical ? 0.25 : 0,
        alignSelf: "stretch",
        "&:hover": { color: "text.secondary" },
        "& .MuiSvgIcon-root": {
          fontSize: 18,
          transform: isVertical ? "rotate(90deg)" : "none",
        },
      }}
    >
      <DragIndicatorIcon />
    </Box>
  );

  const dockedSx = isVertical
    ? {
        height: 1,
        maxHeight: 1,
        flexDirection: "column",
        flexWrap: "wrap",
        alignContent: "flex-start",
        px: 0.5,
        py: 0.5,
        borderRight: "1px solid",
        borderColor: "divider",
      }
    : {
        width: 1,
        flexDirection: "row",
        flexWrap: "wrap",
        px: 0.5,
        py: 0.25,
        ...(dock === "TOP"
          ? { borderBottom: "1px solid", borderColor: "divider" }
          : { borderTop: "1px solid", borderColor: "divider" }),
      };

  const floatingSx = {
    position: "absolute",
    left: 0,
    top: 0,
    transform: `translate(${livePosition.x}px, ${livePosition.y}px)`,
    transition: isDragging ? "none" : "transform 0.1s",
    zIndex: 1,
    maxWidth: FLOATING_MAX_WIDTH,
    flexDirection: "row",
    flexWrap: "wrap",
    px: 0.5,
    py: 0.25,
    borderRadius: "10px",
  };

  return (
    <>
      <Paper
        ref={toolbarRef}
        data-capture-hide
        elevation={isFloating ? 4 : 0}
        square={!isFloating}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: "2px",
          flexShrink: 0,
          boxSizing: "border-box",
          bgcolor: "background.paper",
          userSelect: "none",
          // Size of the buttons (« Commandes » dialog): CSS variables read by
          // every button of the row.
          ...getCommandButtonSizeVars(buttonSize),
          ...(isFloating ? floatingSx : dockedSx),
        }}
      >
        {grip}
        <ButtonToggleTemplatesPopper />
        {entryNodes.length > 0 &&
          !startsWithCreateTemplate &&
          renderDivider("divider-templates-popper")}
        {entryNodes}
        {!smallScreen &&
          entryNodes.length > 0 &&
          renderDivider("divider-shortcuts")}
        {!smallScreen && <ButtonOpenCommandsDialog />}
      </Paper>
      {!smallScreen && <MenuCommandShortcuts ctx={ctx} deps={deps} />}
      {!smallScreen && <DialogCommands />}
      {!smallScreen && <DialogCreateAnnotationTemplateFromCommand />}
      {!smallScreen && <DialogCreateBusinessObjectFromCommand />}
      {!smallScreen && <DialogsAnnotationGroupsFromCommand />}
      {!smallScreen && <PopoverManageLevelPlanesFromCommand />}
      {/* Dock preview while dragging near an edge */}
      {isDragging && snapDock && (
        <Box
          sx={{
            position: "absolute",
            pointerEvents: "none",
            zIndex: 2,
            bgcolor: "primary.main",
            opacity: 0.18,
            ...(snapDock === "TOP" && {
              top: 0,
              left: 0,
              right: 0,
              height: 40,
            }),
            ...(snapDock === "BOTTOM" && {
              bottom: 0,
              left: 0,
              right: 0,
              height: 40,
            }),
            ...(snapDock === "LEFT" && {
              top: 0,
              bottom: 0,
              left: 0,
              width: 40,
            }),
          }}
        />
      )}
    </>
  );
}
