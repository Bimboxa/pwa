import {
  resetConversation,
  setConversation,
  setReasoningLevelId,
} from "Features/chat/chatSlice";

const SESSION_NAME_MAX_LENGTH = 120; // relay limit

// A new session of the chat slice for an AI session (the conversation with
// the relay), named explicitly and — optionally — set on a level and bound
// to an existing relay session (`budgetSessionId`, when re-attaching).
// Returns { chatSessionId, budgetSessionId }.
export default function createAiChatSession(
  store,
  { sessionName, levelId = null, baseMapName = null, budgetSessionId = null }
) {
  store.dispatch(resetConversation({ baseMapName }));
  const chatSessionId = store.getState().chat.activeSessionId;
  const scoped = (action) =>
    store.dispatch({ ...action, meta: { ...action.meta, chatSessionId } });
  scoped(
    setConversation({
      sessionName: (sessionName ?? "").slice(0, SESSION_NAME_MAX_LENGTH),
      sessionNameLocked: true,
      ...(budgetSessionId ? { budgetSessionId } : {}),
    })
  );
  if (levelId) scoped(setReasoningLevelId(levelId));
  return {
    chatSessionId,
    budgetSessionId:
      store.getState().chat.sessions[chatSessionId]?.conversation
        ?.budgetSessionId ?? null,
  };
}
