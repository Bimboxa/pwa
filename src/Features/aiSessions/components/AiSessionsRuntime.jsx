import { useSelector } from "react-redux";

import { selectRunners } from "../aiSessionsSlice";

import ChatSessionProvider from "Features/chat/components/ChatSessionProvider";
import useAssistantRelayConfig from "Features/assistantRelay/hooks/useAssistantRelayConfig";

import useResumeAiSessions from "../hooks/useResumeAiSessions";

import AiSessionRunner from "./AiSessionRunner";

// Carries the AI sessions launched on this device, whether or not the "IA"
// panel is open (renders nothing): one headless runner per session, inside
// the chat session it talks through. At load, it re-attaches to the sessions
// whose relay turn is still running (useResumeAiSessions).
export default function AiSessionsRuntime() {
  // data

  const runners = useSelector(selectRunners);
  const relayConfig = useAssistantRelayConfig();
  const relayReady = Boolean(relayConfig?.enabled && relayConfig?.relayBaseUrl);

  // Sessions left running before a reload: their relay turns went on.
  useResumeAiSessions({ enabled: relayReady });

  // render

  if (!relayReady) return null;

  return Object.values(runners).map((runner) => (
    <ChatSessionProvider
      key={runner.chatSessionId}
      sessionId={runner.chatSessionId}
    >
      <AiSessionRunner runner={runner} />
    </ChatSessionProvider>
  ));
}
