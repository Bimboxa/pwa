// Visibility of a command slot in the toolbar row (CommandsToolbar only — the
// group / right-click menus and the « Commandes » dialog never hide). One
// switch, « Masquer les commandes désactivées » (`hideDisabledCommands`):
// - off: every command is shown (the non-relevant ones disabled);
// - on: the toolbar follows the context — only the commands available in it
//   stay, and while at least one annotation is selected (2D or 3D — the
//   shared selection slice, `ctx.selectedAnnotationIds`) only the ones
//   tagged `usesSelection: true`, plus the few `keepOnSelection: true` ones
//   (« Grille »: ignores the selection but stays useful while editing it).
// An armed command (`state.active`) is always shown so it can be toggled off.
// A command the configuration does not offer (`state.hidden`, see
// getCommandState) is never shown, whatever the switch.
export default function isCommandShown(item, ctx, { hideDisabledCommands }) {
  if (item.state?.hidden) return false;
  if (!hideDisabledCommands) return true;
  if (item.state?.active) return true;
  const hasSelection = ctx.selectedAnnotationIds.length > 0;
  const { usesSelection, keepOnSelection } = item.command;
  if (hasSelection && !usesSelection && !keepOnSelection) return false;
  return Boolean(item.state?.enabled);
}
