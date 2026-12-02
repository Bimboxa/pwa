// Status shown for an AI session row. `runner` is the live runner of the
// session on this device, if any (aiSessionsSlice).
export const AI_SESSION_STATUS = {
  RUNNING: { label: "En cours", color: "secondary" },
  DONE: { label: "Terminée", color: "success" },
  FAILED: { label: "Échec", color: "error" },
  STOPPED: { label: "Arrêtée", color: "warning" },
  INTERRUPTED: { label: "Interrompue", color: "default" },
};

export default function resolveAiSessionStatus(row, runner) {
  if (runner?.running) return "RUNNING";
  if (row?.status === "RUNNING") return "INTERRUPTED";
  return AI_SESSION_STATUS[row?.status] ? row.status : "DONE";
}
