// Tags of the commands (`tags: [...]` in a command definition) — a
// classification the toolbar can filter on.
//
// DRAWING_COMMAND: the command creates, edits or displays annotations (draws,
// cuts, selection tools, move / rotate / hide of an annotation, cut lines,
// mailles, quality tools…). An annotation always needs a host base map, so
// these commands are left out while the scope has no base map
// (ctx.hasNoBaseMap — utils/getCommandState). NOT tagged: the grid, the user
// frame, the reference points, the base map commands and the Infos commands.
// Written as the literal in every command file, so
// `grep -rn '"DRAWING_COMMAND"' src/Features/commandsToolbar/commands` lists
// them (factories only forward `tags`).
export const DRAWING_COMMAND = "DRAWING_COMMAND";

export const COMMAND_TAGS = [DRAWING_COMMAND];

export function hasCommandTag(command, tag) {
  return Boolean(command?.tags?.includes(tag));
}
