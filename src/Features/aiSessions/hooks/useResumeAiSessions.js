import { useEffect, useRef } from "react";
import { useSelector, useStore } from "react-redux";

import { addRunner, markAiSessionLost } from "../aiSessionsSlice";

import db from "App/db/db";

import getUserIdMaster from "Features/auth/utils/getUserIdMaster";
import { fetchChatTurn } from "Features/assistantRelay/services/assistantRelayClient";
import { selectRelayToken } from "Features/assistantRelay/utils/relayConnection";

import createAiChatSession from "../utils/createAiChatSession";

const RETRY_MS = 15_000;

// After a (re)load, or after the runners were unmounted mid-turn (the app
// tree remounts when the network status flips, see AiSessionRunner):
// re-attach to the AI sessions of the selected scope this user left running
// and that no runner carries. Their turns are DETACHED on the relay (`relayTurnId`):
// they went on without the page, or wait for it to apply their drawings.
// For each one, a chat session and a runner in `attach` mode are created —
// the runner replays the turn's journal, then follows it.
//
// A turn the relay no longer knows (404: relay restarted) is left alone: its
// row shows as interrupted and can be relaunched from the panel.
export default function useResumeAiSessions({ enabled }) {
  const store = useStore();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const userProfile = useSelector((s) => s.auth.userProfile);
  const hasToken = useSelector((s) => Boolean(selectRelayToken(s)));
  const userIdMaster = getUserIdMaster(userProfile) ?? null;

  // aiSessionIds whose turn is lost (404): not asked again.
  const settled = useRef(new Set());

  useEffect(() => {
    if (!enabled || !hasToken || !projectId || !scopeId) return;
    let cancelled = false;
    let timer = null;

    async function resume() {
      const rows = await db.aiSessions
        .where("[projectId+scopeId]")
        .equals([projectId, scopeId])
        .toArray();
      let retry = false;
      for (const row of rows) {
        if (cancelled) return;
        if (
          row.deletedAt ||
          row.status !== "RUNNING" ||
          !row.relayTurnId ||
          settled.current.has(row.id) ||
          // Only the launcher's device applies the drawings.
          (row.createdBy?.idMaster ?? null) !== userIdMaster
        )
          continue;
        const hasRunner = () =>
          Object.values(
            store.getState().aiSessions.runnersByChatSessionId
          ).some((r) => r.aiSessionId === row.id);
        if (hasRunner()) continue;
        let turn;
        try {
          turn = await fetchChatTurn(row.relayTurnId);
        } catch (e) {
          if (e?.status === 404) {
            settled.current.add(row.id);
            store.dispatch(markAiSessionLost(row.id));
          } else retry = true; // relay unreachable for now
          continue;
        }
        if (cancelled) return;
        if (!turn || hasRunner()) continue;
        const { chatSessionId } = createAiChatSession(store, {
          sessionName: row.name,
          levelId: row.level?.id ?? null,
          baseMapName: row.baseMapName,
          budgetSessionId: turn.sessionId ?? row.budgetSessionId,
        });
        store.dispatch(
          addRunner({
            chatSessionId,
            aiSessionId: row.id,
            listingId: row.listingId,
            baseMapId: row.baseMapId,
            templateIds: row.request?.templateIds ?? [],
            autoDetect: false,
            message: turn.message || row.name,
            startedAt: row.startedAt,
            // Turns finished before the reload are already on the row.
            offset: { usage: row.usage, cost: row.cost, models: row.models },
            attach: {
              turnId: turn.turnId,
              lastSeq: turn.lastSeq ?? 0,
              waitingFor: turn.waitingFor ?? null,
              waitingSnapshotId: turn.waitingSnapshotId ?? null,
            },
          })
        );
      }
      if (retry && !cancelled) timer = setTimeout(resume, RETRY_MS);
    }

    resume().catch((e) => console.warn("[aiSessions] resume failed", e));
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, hasToken, projectId, scopeId, userIdMaster, store]);
}
