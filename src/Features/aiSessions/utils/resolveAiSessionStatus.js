// Status shown for an AI session row. `runner` is the live runner of the
// session on this device, if any (aiSessionsSlice).
export const AI_SESSION_STATUS = {
  RUNNING: { label: "En cours", color: "secondary" },
  DONE: { label: "Terminée", color: "success" },
  FAILED: { label: "Échec", color: "error" },
  STOPPED: { label: "Arrêtée", color: "warning" },
  RESUMING: { label: "Reprise…", color: "secondary" },
  INTERRUPTED: { label: "Interrompue", color: "default" },
};

// canResume: this device is about to re-attach to the row's relay turn
// (useResumeAiSessions) — the session is not interrupted, only out of sight.
export default function resolveAiSessionStatus(
  row,
  runner,
  { canResume } = {}
) {
  if (runner?.running) return "RUNNING";
  if (row?.status === "RUNNING") return canResume ? "RESUMING" : "INTERRUPTED";
  return AI_SESSION_STATUS[row?.status] ? row.status : "DONE";
}
