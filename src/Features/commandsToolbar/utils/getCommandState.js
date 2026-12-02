import {
  ALL_EDITORS,
  UNAVAILABLE_IN_EDITOR_REASON,
} from "../constants/commandEditors";

export const DISABLED_STATE = Object.freeze({ enabled: false });

// A command the organisation's configuration does not offer
// (command.isOffered): never shown anywhere, whatever « Masquer les commandes
// désactivées » says.
export const NOT_OFFERED_STATE = Object.freeze({
  enabled: false,
  hidden: true,
});

// False when the command declares `isOffered(appConfig)` and the
// configuration does not provide what it needs (e.g. no scale figure).
export function isCommandOffered(command, appConfig) {
  return !command?.isOffered || Boolean(command.isOffered(appConfig));
}

// Resolved state of a command for the current context — the ONE truth the
// toolbar button, the group menus and the hotkey listener share:
//   { enabled: boolean, reason?: string, active?: boolean, hidden?: boolean }
// `hidden` (NOT_OFFERED_STATE) = not offered by the configuration: the
// command is left out of the toolbar, the menus and the dialog.
// The editor gate (command.editors) is applied here so every command file
// only describes its own conditions.
export default function getCommandState(command, ctx) {
  if (!ctx) return DISABLED_STATE;
  if (!isCommandOffered(command, ctx.appConfig)) return NOT_OFFERED_STATE;
  const editors = command.editors ?? ALL_EDITORS;
  if (!editors.includes(ctx.editor)) {
    return {
      enabled: false,
      reason: UNAVAILABLE_IN_EDITOR_REASON[ctx.editor],
    };
  }
  try {
    const state = command.getState?.(ctx);
    if (!state) return DISABLED_STATE;
    return state;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.error(
        `[commandsToolbar] getState of ${command.key} threw`,
        error
      );
    }
    return DISABLED_STATE;
  }
}
