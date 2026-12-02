import db, { withSystemWrite } from "App/db/db";

import computeDetectedTemplates from "../utils/computeDetectedTemplates";

// End of a turn of an AI session: write what the session cost and drew to
// its trace row (db.aiSessions) — ONE update per turn.
//
//   chatSession: the session's projection of the chat slice (messages,
//     conversation.usage — summed from the relay's `done` events).
//   status: "DONE" | "FAILED" | "STOPPED"
//   offset: { usage, cost, models } already on the row that the conversation
//     in memory does NOT contain (turns made before a reload or a relaunch):
//     added to what the conversation reports.
export default async function finalizeAiSessionService({
  aiSessionId,
  chatSession,
  status,
  error = null,
  offset = null,
}) {
  const row = await db.aiSessions.get(aiSessionId);
  if (!row) return null;

  const usage = chatSession?.conversation?.usage ?? {};
  const before = offset?.usage ?? {};
  const sum = (key) => (before[key] ?? 0) + (usage[key] ?? 0);
  const models = [
    ...new Set(
      [
        ...(offset?.models ?? []),
        ...(chatSession?.messages ?? []).flatMap((m) => m.models ?? []),
      ].map(String)
    ),
  ];

  const annotations = await db.annotations
    .where("listingId")
    .equals(row.listingId)
    .toArray();
  const templates = await db.annotationTemplates
    .where("listingId")
    .equals(row.listingId)
    .toArray();
  const detectedTemplates = computeDetectedTemplates({
    annotations,
    templatesById: Object.fromEntries(templates.map((t) => [t.id, t])),
    listingId: row.listingId,
    listingName: row.listingName,
    baseMapId: row.baseMapId,
    startedAt: row.startedAt,
  });

  const changes = {
    status,
    error: error ?? null,
    models,
    usage: {
      turns: sum("turns"),
      calls: sum("calls"),
      inputTokens: sum("inputTokens"),
      cachedTokens: sum("cachedTokens"),
      outputTokens: sum("outputTokens"),
      reasoningTokens: sum("reasoningTokens"),
    },
    cost: {
      micros: (offset?.cost?.micros ?? 0) + (usage.costMicros ?? 0),
      currency: "EUR",
      complete:
        usage.costComplete !== false && offset?.cost?.complete !== false,
    },
    detectedTemplates,
    endedAt: new Date().toISOString(),
  };

  try {
    await db.aiSessions.update(aiSessionId, changes);
  } catch (e) {
    // The user moved to another scope meanwhile (scope guards): the trace of
    // a session that ran must still be closed.
    console.warn("[aiSessions] guarded write, falling back", e);
    await withSystemWrite(() => db.aiSessions.update(aiSessionId, changes));
  }
  return changes;
}
