import { useCallback } from "react";
import { useStore } from "react-redux";

import { addRunner } from "../aiSessionsSlice";

import db from "App/db/db";

import buildAutoDetectMessage from "../utils/buildAutoDetectMessage";
import createAiChatSession from "../utils/createAiChatSession";

// Relaunch an AI session whose relay turn is gone (relay restarted, or a
// session from before detached turns): same request, same trace row. The
// annotations already drawn are sent as context, so nothing is drawn twice;
// what the row already counts (tokens, cost) is kept and added to.
// The files joined at the first launch are not sent again.
export default function useRelaunchAiSession() {
  const store = useStore();

  return useCallback(
    async (row) => {
      const request = row.request ?? {};
      const templateIds = request.templateIds ?? [];
      const { message, autoDetect } = buildAutoDetectMessage({
        currentListing: templateIds.length > 0,
        autonomous: request.autonomous,
        description: request.autonomousDescription ?? "",
        instructions: request.description ?? "",
      });
      const { chatSessionId, budgetSessionId } = createAiChatSession(store, {
        sessionName: row.name,
        levelId: row.level?.id ?? null,
        baseMapName: row.baseMapName,
      });
      await db.aiSessions.update(row.id, {
        status: "RUNNING",
        error: null,
        endedAt: null,
        budgetSessionId,
        relayTurnId: null,
      });
      store.dispatch(
        addRunner({
          chatSessionId,
          aiSessionId: row.id,
          listingId: row.listingId,
          baseMapId: row.baseMapId,
          templateIds,
          autoDetect,
          message,
          startedAt: row.startedAt,
          offset: { usage: row.usage, cost: row.cost, models: row.models },
        })
      );
    },
    [store]
  );
}
