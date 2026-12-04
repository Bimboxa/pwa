export const SESSION_NAME_MAX_LENGTH = 120; // relay limit

// Default name of an AI session: "<base map name> • <listing name>".
// A missing name is skipped (no dangling separator). Truncated to the relay
// limit so that long names never block the launch.
export default function getDefaultAiSessionName({ baseMap, listing }) {
  return [baseMap?.name, listing?.name]
    .map((s) => (s ?? "").trim())
    .filter(Boolean)
    .join(" • ")
    .slice(0, SESSION_NAME_MAX_LENGTH)
    .trim();
}
