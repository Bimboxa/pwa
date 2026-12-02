import { useMemo } from "react";
import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { selectRunners } from "../aiSessionsSlice";

import db from "App/db/db";

import getUserIdMaster from "Features/auth/utils/getUserIdMaster";
import useAssistantRelayConfig from "Features/assistantRelay/hooks/useAssistantRelayConfig";
import { selectRelayToken } from "Features/assistantRelay/utils/relayConnection";

import resolveAiSessionStatus from "../utils/resolveAiSessionStatus";

// AI sessions of the selected scope, newest first. Each row gets:
//   displayStatus — the stored status; for a RUNNING row that no runner of
//     this device carries: RESUMING while this device is re-attaching to its
//     relay turn (reload, remount), else INTERRUPTED (session of another
//     user, turn lost by the relay);
//   chatSessionId — the live conversation, when it is still in memory.
export default function useAiSessions() {
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const runners = useSelector(selectRunners);
  const lostAiSessionIds = useSelector((s) => s.aiSessions.lostAiSessionIds);
  const userProfile = useSelector((s) => s.auth.userProfile);
  const userIdMaster = getUserIdMaster(userProfile) ?? null;
  const hasToken = useSelector((s) => Boolean(selectRelayToken(s)));
  const relayConfig = useAssistantRelayConfig();
  const relayReady = Boolean(
    hasToken && relayConfig?.enabled && relayConfig?.relayBaseUrl
  );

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
      // Same conditions as useResumeAiSessions.
      const canResume =
        relayReady &&
        Boolean(row.relayTurnId) &&
        !lostAiSessionIds[row.id] &&
        (row.createdBy?.idMaster ?? null) === userIdMaster;
      return {
        ...row,
        displayStatus: resolveAiSessionStatus(row, runner, { canResume }),
        chatSessionId: runner?.chatSessionId ?? null,
      };
    });
  }, [rows, runners, lostAiSessionIds, userIdMaster, relayReady]);
}
