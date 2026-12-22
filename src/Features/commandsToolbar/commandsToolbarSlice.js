import { createSlice } from "@reduxjs/toolkit";

import {
  loadCommandsToolbarLayout,
  saveCommandsToolbarLayout,
} from "./services/commandsToolbarLocalStorage";
import { DEFAULT_SHORTCUT_COMMAND_KEYS } from "./constants/defaultShortcuts";
import {
  DEFAULT_COMMAND_BUTTON_SIZE,
  isCommandButtonSize,
} from "./constants/commandButtonSizes";

// Layout state of the unified commands toolbar (CommandsToolbar), hydrated
// from localStorage and written back on every change:
// - dock: "TOP" | "BOTTOM" | "LEFT" (in-flow strip reserving its space on
//   that edge of the editors area) | "FLOATING" (absolute layer over the
//   editors, dragged freely). Default LEFT (vertical strip against the left
//   edge) until the user moves it; a floating toolbar paints over the edit
//   poppers of the editors (PanelShowable is a stacking context).
// - position: floating offset in px from the editors area's top-left corner.
// - lastUsedByGroup: command (or variant) key shown as the primary slot of
//   every UI group of constants/toolbarLayout.js.
// - shortcutCommandKeys: ordered command keys of the right-click shortcuts
//   menu of the editors (MenuCommandShortcuts), chosen in the « Commandes »
//   dialog (commandsDialogOpen — not persisted).
// - hideDisabledCommands: the toolbar only shows the commands available in
//   the current context (selection, 2D vs 3D editor) instead of greying the
//   others. Default true; option of the « Commandes » dialog.
// - buttonSize: "SMALL" | "MEDIUM" | "LARGE" — size of the toolbar buttons
//   (constants/commandButtonSizes.js). Default SMALL; option of the
//   « Commandes » dialog.
const persisted = loadCommandsToolbarLayout();

const initialState = {
  dock: persisted.dock ?? "LEFT",
  position: persisted.position ?? { x: 24, y: 24 },
  lastUsedByGroup: persisted.lastUsedByGroup ?? {},
  shortcutCommandKeys:
    persisted.shortcutCommandKeys ?? DEFAULT_SHORTCUT_COMMAND_KEYS,
  hideDisabledCommands: persisted.hideDisabledCommands ?? true,
  buttonSize: persisted.buttonSize ?? DEFAULT_COMMAND_BUTTON_SIZE,
  commandsDialogOpen: false,
  // « Nouveau gabarit » (CREATE_ANNOTATION_TEMPLATE): its dialog is open
  // (DialogCreateAnnotationTemplateFromCommand, mounted by the toolbar).
  createAnnotationTemplateDialogOpen: false,
  createAnnotationTemplateDialogSource: null,
  // « Nouvel objet » (CREATE_BUSINESS_OBJECT, business-objects modules):
  // creation dialog open (DialogCreateBusinessObjectFromCommand).
  createBusinessObjectDialogOpen: false,
  // « Ajouter un groupe » / « Gérer les groupes » (ADD_ANNOTATION_GROUP,
  // MANAGE_ANNOTATION_GROUPS): the dialog open, "CREATE" | "MANAGE" | null
  // (DialogsAnnotationGroupsFromCommand, mounted by the toolbar).
  annotationGroupsDialog: null,
  // « Gestionnaire des plans de niveau » (MANAGE_LEVEL_PLANES): dialog open
  // (DialogManageLevelPlanesFromCommand, mounted by the toolbar).
  levelPlanesDialogOpen: false,
};

function uniqueKeys(keys) {
  return [...new Set((keys ?? []).filter((k) => typeof k === "string"))];
}

const commandsToolbarSlice = createSlice({
  name: "commandsToolbar",
  initialState,
  reducers: {
    setCommandsToolbarDock: (state, action) => {
      state.dock = action.payload;
      saveCommandsToolbarLayout({ dock: state.dock });
    },
    setCommandsToolbarPosition: (state, action) => {
      const { x, y } = action.payload ?? {};
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      state.position = { x, y };
      saveCommandsToolbarLayout({ position: state.position });
    },
    setCommandsToolbarLastUsed: (state, action) => {
      const { groupKey, commandKey } = action.payload ?? {};
      if (!groupKey || !commandKey) return;
      state.lastUsedByGroup[groupKey] = commandKey;
      saveCommandsToolbarLayout({ lastUsedByGroup: state.lastUsedByGroup });
    },
    // Whole ordered list (reorder / reset).
    setShortcutCommandKeys: (state, action) => {
      state.shortcutCommandKeys = uniqueKeys(action.payload);
      saveCommandsToolbarLayout({
        shortcutCommandKeys: state.shortcutCommandKeys,
      });
    },
    // Check / uncheck one command: appended at the end / removed.
    toggleShortcutCommand: (state, action) => {
      const key = action.payload;
      if (!key) return;
      state.shortcutCommandKeys = state.shortcutCommandKeys.includes(key)
        ? state.shortcutCommandKeys.filter((k) => k !== key)
        : [...state.shortcutCommandKeys, key];
      saveCommandsToolbarLayout({
        shortcutCommandKeys: state.shortcutCommandKeys,
      });
    },
    setHideDisabledCommands: (state, action) => {
      state.hideDisabledCommands = Boolean(action.payload);
      saveCommandsToolbarLayout({
        hideDisabledCommands: state.hideDisabledCommands,
      });
    },
    setCommandsToolbarButtonSize: (state, action) => {
      if (!isCommandButtonSize(action.payload)) return;
      state.buttonSize = action.payload;
      saveCommandsToolbarLayout({ buttonSize: state.buttonSize });
    },
    setCommandsDialogOpen: (state, action) => {
      state.commandsDialogOpen = Boolean(action.payload);
    },
    // payload: boolean, or { open, source } — source "HOTKEY" when the
    // dialog is opened from the N hotkey (it then opens on the quick text).
    setCreateAnnotationTemplateDialogOpen: (state, action) => {
      const payload = action.payload;
      const open = Boolean(payload?.open ?? payload);
      state.createAnnotationTemplateDialogOpen = open;
      state.createAnnotationTemplateDialogSource = open
        ? (payload?.source ?? null)
        : null;
    },
    setCreateBusinessObjectDialogOpen: (state, action) => {
      state.createBusinessObjectDialogOpen = Boolean(action.payload);
    },
    setAnnotationGroupsDialog: (state, action) => {
      const dialog = action.payload;
      state.annotationGroupsDialog =
        dialog === "CREATE" || dialog === "MANAGE" ? dialog : null;
    },
    setLevelPlanesDialogOpen: (state, action) => {
      state.levelPlanesDialogOpen = Boolean(action.payload);
    },
  },
});

export const {
  setCommandsToolbarDock,
  setCommandsToolbarPosition,
  setCommandsToolbarLastUsed,
  setShortcutCommandKeys,
  toggleShortcutCommand,
  setHideDisabledCommands,
  setCommandsToolbarButtonSize,
  setCommandsDialogOpen,
  setCreateAnnotationTemplateDialogOpen,
  setCreateBusinessObjectDialogOpen,
  setAnnotationGroupsDialog,
  setLevelPlanesDialogOpen,
} = commandsToolbarSlice.actions;

export const selectCommandsToolbarDock = (s) => s.commandsToolbar.dock;
export const selectCommandsToolbarPosition = (s) => s.commandsToolbar.position;
export const selectCommandsToolbarLastUsedByGroup = (s) =>
  s.commandsToolbar.lastUsedByGroup;
export const selectShortcutCommandKeys = (s) =>
  s.commandsToolbar.shortcutCommandKeys;
export const selectHideDisabledCommands = (s) =>
  s.commandsToolbar.hideDisabledCommands;
export const selectCommandsToolbarButtonSize = (s) =>
  s.commandsToolbar.buttonSize;
export const selectCommandsDialogOpen = (s) =>
  s.commandsToolbar.commandsDialogOpen;

export const selectCreateAnnotationTemplateDialogOpen = (s) =>
  s.commandsToolbar.createAnnotationTemplateDialogOpen;
export const selectCreateAnnotationTemplateDialogSource = (s) =>
  s.commandsToolbar.createAnnotationTemplateDialogSource;
export const selectCreateBusinessObjectDialogOpen = (s) =>
  s.commandsToolbar.createBusinessObjectDialogOpen;
export const selectAnnotationGroupsDialog = (s) =>
  s.commandsToolbar.annotationGroupsDialog;

export const selectLevelPlanesDialogOpen = (s) =>
  s.commandsToolbar.levelPlanesDialogOpen;

export default commandsToolbarSlice.reducer;
