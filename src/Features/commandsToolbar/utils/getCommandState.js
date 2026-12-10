import {
  ALL_EDITORS,
  UNAVAILABLE_IN_EDITOR_REASON,
} from "../constants/commandEditors";
import { DRAWING_COMMAND, hasCommandTag } from "../constants/commandTags";

export const DISABLED_STATE = Object.freeze({ enabled: false });

// A command the organisation's configuration does not offer
// (command.isOffered): never shown anywhere, whatever « Masquer les commandes
// désactivées » says.
export const NOT_OFFERED_STATE = Object.freeze({
  enabled: false,
  hidden: true,
});

// A drawing command (tag DRAWING_COMMAND) while the scope has no base map
// (ctx.hasNoBaseMap): an annotation needs a host base map, so the command is
// left out of the toolbar and the menus until one is created.
export const NO_BASE_MAP_STATE = Object.freeze({
  enabled: false,
  hidden: true,
  reason: "Ajoutez un fond de plan pour commencer à dessiner",
});

// False when the command declares `isOffered(appConfig)` and the
// configuration does not provide what it needs (e.g. no scale figure).
export function isCommandOffered(command, appConfig) {
  return !command?.isOffered || Boolean(command.isOffered(appConfig));
}

// Resolved state of a command for the current context — the ONE truth the
// toolbar button, the group menus and the hotkey listener share:
//   { enabled: boolean, reason?: string, active?: boolean, hidden?: boolean }
// `hidden` = left out of the toolbar and the menus: not offered by the
// configuration (NOT_OFFERED_STATE — out of the dialog too), or a drawing
// command without any base map in the scope (NO_BASE_MAP_STATE).
// The editor gate (command.editors) is applied here so every command file
// only describes its own conditions.
export default function getCommandState(command, ctx) {
  if (!ctx) return DISABLED_STATE;
  if (!isCommandOffered(command, ctx.appConfig)) return NOT_OFFERED_STATE;
  if (ctx.hasNoBaseMap && hasCommandTag(command, DRAWING_COMMAND)) {
    return NO_BASE_MAP_STATE;
  }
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
