import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";

import { Stack } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";

import chatDarkTheme from "Features/chat/chatDarkTheme";
import ChatMessage from "Features/chat/components/ChatMessage";
import ChatMessageAssistant from "Features/chat/components/ChatMessageAssistant";
import ThinkingBubble from "Features/chat/components/ThinkingBubble";

// Read-only conversation of an AI session — rendered inside the session's
// ChatSessionProvider, so `state.chat` is that session. Same message
// components (and dark theme) as the chat panel.
export default function SectionAiSessionConversation() {
  // data

  const messages = useSelector((s) => s.chat.messages);
  const isThinking = useSelector((s) => s.chat.isThinking);

  // effect - the last message stays in view while the answer streams

  const listRef = useRef(null);
  const last = messages[messages.length - 1];
  const scrollKey = `${messages.length}:${last?.content?.length ?? 0}:${last?.actions?.length ?? 0}:${isThinking}`;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [scrollKey]);

  // render

  return (
    <ThemeProvider theme={chatDarkTheme}>
      <Stack
        ref={listRef}
        spacing={2.5}
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          px: 2,
          py: 2,
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        {messages.map((msg, i) =>
          msg.type === "assistant" ? (
            <ChatMessageAssistant key={msg.id ?? i} message={msg} />
          ) : (
            <ChatMessage
              key={msg.id ?? i}
              role={msg.role}
              content={msg.content}
              images={msg.images}
            />
          )
        )}
        {isThinking && <ThinkingBubble />}
      </Stack>
    </ThemeProvider>
  );
}
