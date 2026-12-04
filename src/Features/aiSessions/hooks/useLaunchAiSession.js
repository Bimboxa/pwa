import { useCallback } from "react";
import { useSelector, useStore } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";

import { addRunner, setSelectedAiSessionId } from "../aiSessionsSlice";

import db from "App/db/db";

import getUserTrigram from "Features/auth/utils/getUserTrigram";
import getUserIdMaster from "Features/auth/utils/getUserIdMaster";

import { setAiSessionFiles } from "../utils/aiSessionFilesRegistry";
import buildAutoDetectMessage from "../utils/buildAutoDetectMessage";
import createAiChatSession from "../utils/createAiChatSession";
import getDefaultAiSessionName, {
  SESSION_NAME_MAX_LENGTH,
} from "../utils/getDefaultAiSessionName";

// Launch a "Détection auto" session on a listing:
//   1. a new chat session (the conversation with the relay), named and set
//      on the picked level;
//   2. its trace row in db.aiSessions (status RUNNING);
//   3. a runner (aiSessionsSlice) — AiSessionsRuntime then sends the turn.
// Returns the aiSessionId.
export default function useLaunchAiSession() {
  const store = useStore();
  const userProfile = useSelector((s) => s.auth.userProfile);

  return useCallback(
    async ({
      name,
      listing,
      baseMap,
      level,
      templateIds = [],
      instructions = "",
      autonomous = false,
      autonomousDescription = "",
      files = [],
    }) => {
      const state = store.getState();
      const projectId = state.projects.selectedProjectId;
      const scopeId = state.scopes.selectedScopeId;
      if (!projectId || !scopeId || !listing?.id || !baseMap?.id)
        throw new Error("Sélectionnez un fond de plan et une liste.");

      const sessionName =
        (name ?? "").trim().slice(0, SESSION_NAME_MAX_LENGTH) ||
        getDefaultAiSessionName({ baseMap, listing });
      const { message, autoDetect } = buildAutoDetectMessage({
        currentListing: templateIds.length > 0,
        autonomous,
        description: autonomousDescription,
        instructions,
      });

      // 1. chat session (becomes the active one of the chat slice)
      const { chatSessionId, budgetSessionId } = createAiChatSession(store, {
        sessionName,
        levelId: level?.id ?? null,
        baseMapName: baseMap.name,
      });

      // 2. trace row
      const aiSessionId = nanoid();
      const startedAt = new Date().toISOString();
      await db.aiSessions.add({
        id: aiSessionId,
        projectId,
        scopeId,
        listingId: listing.id,
        listingName: listing.name ?? null,
        baseMapId: baseMap.id,
        baseMapName: baseMap.name ?? null,
        name: sessionName,
        kind: "AUTO_DETECTION",
        status: "RUNNING",
        error: null,
        level: level
          ? { id: level.id, label: level.label ?? null, model: level.model }
          : null,
        models: [],
        request: {
          description: instructions.trim(),
          templateIds,
          autonomous: Boolean(autonomous),
          autonomousDescription: autonomous ? autonomousDescription.trim() : "",
          attachmentNames: files.map((f) => f.name),
        },
        usage: {
          turns: 0,
          calls: 0,
          inputTokens: 0,
          cachedTokens: 0,
          outputTokens: 0,
          reasoningTokens: 0,
        },
        cost: { micros: 0, currency: "EUR", complete: true },
        detectedTemplates: [],
        createdBy: {
          idMaster: getUserIdMaster(userProfile) ?? null,
          trigram: getUserTrigram(userProfile) ?? null,
        },
        budgetSessionId,
        relayTurnId: null,
        startedAt,
        endedAt: null,
      });

      // 3. runner
      setAiSessionFiles(aiSessionId, files);
      store.dispatch(
        addRunner({
          chatSessionId,
          aiSessionId,
          listingId: listing.id,
          baseMapId: baseMap.id,
          templateIds,
          autoDetect,
          message,
          startedAt,
        })
      );
      store.dispatch(setSelectedAiSessionId(aiSessionId));
      return aiSessionId;
    },
    [store, userProfile]
  );
}
