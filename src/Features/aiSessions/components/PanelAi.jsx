import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import useScopeWording from "Features/scopes/hooks/useScopeWording";
import { setSelectedAiSessionId } from "../aiSessionsSlice";

import { Box, Chip, Divider, Typography } from "@mui/material";
import { AutoAwesome } from "@mui/icons-material";

import useAiSessions from "../hooks/useAiSessions";

import {
  formatCost,
  formatTokens,
  sumAiSessions,
} from "../utils/formatAiSessionNumbers";

import ListAiSessions from "./ListAiSessions";
import SectionAiSessionDetail from "./SectionAiSessionDetail";

// "IA" right-panel tool: the AI sessions of the scope. Header = totals of the
// scope (sessions, tokens in / out, cost); body = the list, or the detail of
// the selected session (opened from the list or from a listing's band).
export default function PanelAi() {
  // strings

  const scopeW = useScopeWording();
  const titleS = "Sessions IA";
  const emptyS = `Aucune session IA dans ${scopeW.this}. Lancez une « Détection auto » depuis le menu ··· d'une liste d'annotations.`;

  // data

  const dispatch = useDispatch();
  const sessions = useAiSessions();
  const selectedId = useSelector((s) => s.aiSessions.selectedAiSessionId);
  const selected = sessions.find((s) => s.id === selectedId) ?? null;

  // helpers

  const total = sumAiSessions(sessions);

  // effect - a selection that left the scope falls back on the list

  useEffect(() => {
    if (selectedId && sessions.length && !selected)
      dispatch(setSelectedAiSessionId(null));
  }, [selectedId, selected, sessions.length, dispatch]);

  // render

  return (
    <Box
      sx={{
        height: 1,
        width: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        bgcolor: "background.default",
      }}
    >
      <Box sx={{ px: 2, py: 1.5 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <AutoAwesome sx={{ fontSize: 20, color: "secondary.main" }} />
          <Typography variant="h6">{titleS}</Typography>
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 1 }}>
          <Chip
            size="small"
            label={`${total.count} session${total.count > 1 ? "s" : ""}`}
          />
          <Chip
            size="small"
            variant="outlined"
            label={`${formatTokens(total.inputTokens)} in`}
          />
          <Chip
            size="small"
            variant="outlined"
            label={`${formatTokens(total.outputTokens)} out`}
          />
          <Chip
            size="small"
            variant="outlined"
            label={formatCost(total.cost)}
          />
        </Box>
      </Box>
      <Divider />

      <Box
        sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}
      >
        {selected ? (
          <SectionAiSessionDetail
            session={selected}
            onBack={() => dispatch(setSelectedAiSessionId(null))}
          />
        ) : sessions.length === 0 ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ m: "auto", px: 3, textAlign: "center" }}
          >
            {emptyS}
          </Typography>
        ) : (
          <ListAiSessions
            sessions={sessions}
            onSelect={(id) => dispatch(setSelectedAiSessionId(id))}
          />
        )}
      </Box>
    </Box>
  );
}
