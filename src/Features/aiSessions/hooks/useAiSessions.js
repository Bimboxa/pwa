import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { selectRunners } from "../aiSessionsSlice";

import db from "App/db/db";

import resolveAiSessionStatus from "../utils/resolveAiSessionStatus";

// AI sessions of the selected scope, newest first. Each row gets:
//   displayStatus — the stored status, or INTERRUPTED for a RUNNING row that
//     no runner of this device carries (reload, session of another user);
//   chatSessionId — the live conversation, when it is still in memory.
export default function useAiSessions() {
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const runners = useSelector(selectRunners);

  const rows = useLiveQuery(async () => {
    if (!projectId || !scopeId) return [];
    const sessions = await db.aiSessions
      .where("[projectId+scopeId]")
      .equals([projectId, scopeId])
      .toArray();
    return sessions
      .filter((s) => !s.deletedAt)
      .sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
  }, [projectId, scopeId]);

  return useMemo(() => {
    const runnerByAiSessionId = {};
    for (const runner of Object.values(runners))
      runnerByAiSessionId[runner.aiSessionId] = runner;
    return (rows ?? []).map((row) => {
      const runner = runnerByAiSessionId[row.id];
      return {
        ...row,
        displayStatus: resolveAiSessionStatus(row, runner),
        chatSessionId: runner?.chatSessionId ?? null,
      };
    });
  }, [rows, runners]);
}
