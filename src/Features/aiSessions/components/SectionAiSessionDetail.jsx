import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";

import { requestStop, requestTurn } from "../aiSessionsSlice";

import {
  Box,
  Button,
  Divider,
  IconButton,
  InputBase,
  Typography,
} from "@mui/material";
import { ArrowBack, Replay, Send, Stop } from "@mui/icons-material";

import ChatSessionProvider from "Features/chat/components/ChatSessionProvider";

import getUserIdMaster from "Features/auth/utils/getUserIdMaster";

import useRelaunchAiSession from "../hooks/useRelaunchAiSession";
import { formatCost, formatTokens } from "../utils/formatAiSessionNumbers";

import ChipAiSessionStatus from "./ChipAiSessionStatus";
import SectionAiSessionConversation from "./SectionAiSessionConversation";
import getReasoningLevelLabel from "../utils/getReasoningLevelLabel";

// Detail of one AI session: its trace (who, what, cost, what was drawn) and,
// while the conversation is still in memory on this device, the live
// conversation with a stop button and a follow-up field.
export default function SectionAiSessionDetail({ session, onBack }) {
  // strings

  const backS = "Sessions";
  const detectedS = "Annotations créées";
  const nothingDetectedS = "Aucune annotation créée pour l'instant.";
  const newS = "nouveau gabarit";
  const noConversationS =
    "La conversation n'est plus disponible : session lancée par quelqu'un d'autre, ou serveur IA redémarré entre-temps.";
  const resumingS =
    "Reprise de la session en cours : la conversation revient dans un instant.";
  const followUpS = "Préciser, corriger, relancer…";
  const stopS = "Arrêter";
  const relaunchS = "Relancer la session";
  const relaunchHelpS =
    "La demande est renvoyée telle quelle ; les annotations déjà dessinées sont conservées et prises en compte. Affichez le fond de plan de la session pour qu'elle démarre.";

  // data

  const dispatch = useDispatch();
  const chatSessionId = session.chatSessionId;
  const running = session.displayStatus === "RUNNING";
  // The relay turn still runs, this device is re-attaching to it.
  const resuming = session.displayStatus === "RESUMING";
  const userProfile = useSelector((s) => s.auth.userProfile);
  const relaunchAiSession = useRelaunchAiSession();
  // The conversation is gone and the session is not running any more: only
  // its launcher may send the request again.
  const canRelaunch =
    chatSessionId == null &&
    !running &&
    !resuming &&
    session.kind === "AUTO_DETECTION" &&
    (session.createdBy?.idMaster ?? null) ===
      (getUserIdMaster(userProfile) ?? null);

  // state

  const [draft, setDraft] = useState("");

  // helpers

  const rows = [
    ["Liste", session.listingName],
    ["Fond de plan", session.baseMapName],
    ["Modèle", getReasoningLevelLabel(session.level) || session.level?.model],
    ["Modèles utilisés", (session.models ?? []).join(" → ")],
    ["Lancée par", session.createdBy?.trigram],
    [
      "Tokens",
      `${formatTokens(session.usage?.inputTokens)} in · ${formatTokens(session.usage?.outputTokens)} out`,
    ],
    ["Coût", formatCost(session.cost)],
  ].filter(([, value]) => Boolean(value));
  const detected = session.detectedTemplates ?? [];

  // handlers

  function handleSend() {
    const text = draft.trim();
    if (!text || running || chatSessionId == null) return;
    dispatch(requestTurn({ chatSessionId, id: nanoid(), text }));
    setDraft("");
  }

  // render

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}
    >
      <Box sx={{ px: 1, pt: 0.5 }}>
        <Button
          size="small"
          color="inherit"
          startIcon={<ArrowBack sx={{ fontSize: 16 }} />}
          onClick={onBack}
        >
          {backS}
        </Button>
      </Box>

      <Box sx={{ px: 2, pb: 1.5, maxHeight: "45%", overflowY: "auto" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
          <Typography
            variant="subtitle2"
            noWrap
            sx={{ flex: 1, minWidth: 0, fontWeight: "bold" }}
          >
            {session.name}
          </Typography>
          <ChipAiSessionStatus status={session.displayStatus} />
        </Box>
        {rows.map(([label, value]) => (
          <Box key={label} sx={{ display: "flex", gap: 1 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ width: 110, flexShrink: 0 }}
            >
              {label}
            </Typography>
            <Typography variant="caption" sx={{ minWidth: 0 }}>
              {value}
            </Typography>
          </Box>
        ))}
        {Boolean(session.error) && (
          <Typography variant="caption" color="error" sx={{ display: "block" }}>
            {session.error}
          </Typography>
        )}

        <Typography variant="caption" sx={{ display: "block", mt: 1 }}>
          {detectedS}
        </Typography>
        {detected.length === 0 ? (
          <Typography variant="caption" color="text.secondary">
            {nothingDetectedS}
          </Typography>
        ) : (
          detected.map((item) => (
            <Box
              key={item.annotationTemplateId ?? "none"}
              sx={{ display: "flex", gap: 1, alignItems: "baseline" }}
            >
              <Typography
                variant="caption"
                noWrap
                sx={{ flex: 1, minWidth: 0 }}
              >
                {[item.listingName, item.label ?? "Sans gabarit"]
                  .filter(Boolean)
                  .join(" · ")}
                {item.isNew ? ` (${newS})` : ""}
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: "bold" }}>
                {item.count}
              </Typography>
            </Box>
          ))
        )}
      </Box>
      <Divider />

      {chatSessionId == null ? (
        <Box sx={{ px: 2, py: 2 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block" }}
          >
            {resuming ? resumingS : noConversationS}
          </Typography>
          {canRelaunch && (
            <>
              <Button
                size="small"
                variant="outlined"
                color="secondary"
                startIcon={<Replay sx={{ fontSize: 16 }} />}
                onClick={() => relaunchAiSession(session)}
                sx={{ mt: 1.5 }}
              >
                {relaunchS}
              </Button>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 0.5 }}
              >
                {relaunchHelpS}
              </Typography>
            </>
          )}
        </Box>
      ) : (
        <>
          <ChatSessionProvider sessionId={chatSessionId}>
            <SectionAiSessionConversation />
          </ChatSessionProvider>
          <Divider />
          <Box
            sx={{ display: "flex", alignItems: "flex-end", gap: 0.5, p: 1 }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <InputBase
              multiline
              maxRows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={followUpS}
              disabled={running}
              inputProps={{ maxLength: 8000 }}
              sx={{
                flex: 1,
                px: 1.5,
                py: 0.75,
                fontSize: 13,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
              }}
            />
            {running ? (
              <IconButton
                size="small"
                color="error"
                aria-label={stopS}
                onClick={() => dispatch(requestStop(chatSessionId))}
              >
                <Stop />
              </IconButton>
            ) : (
              <IconButton
                size="small"
                color="secondary"
                disabled={!draft.trim()}
                onClick={handleSend}
              >
                <Send />
              </IconButton>
            )}
          </Box>
        </>
      )}
    </Box>
  );
}
