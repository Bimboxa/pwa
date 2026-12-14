import { useLiveQuery } from "dexie-react-hooks";

import { Box, Button, Typography } from "@mui/material";

import useSelectAnnotationFromPanel from "Features/panelDrawing/hooks/useSelectAnnotationFromPanel";

import db from "App/db/db";

import { HOST_PART_KIND_ZONE } from "../constants/hostPartConstants";
import isHostPartAnnotation from "../utils/isHostPartAnnotation";

// Properties panel of an annotation painted on a part of a host (2D brush,
// « Partie » target): which host it is linked to, and a shortcut to select
// it. Self-hiding for any other annotation.
export default function SectionAnnotationHostPart({ annotation }) {
  // strings

  const titleS = "Partie peinte";
  const zoneS = "Zone reliée à";
  const segmentS = "Segment relié à";
  const hostFallbackS = "Annotation hôte";
  const helperS =
    "Sa géométrie suit l'annotation hôte : elle ne se modifie pas directement.";
  const selectS = "Sélectionner l'hôte";
  const tabHintS = "Raccourci clavier pour atteindre l'annotation hôte : Tab";

  // data

  const isHostPart = isHostPartAnnotation(annotation);
  const hostId = isHostPart ? annotation.autoCreatedFrom : null;
  const host = useLiveQuery(
    async () => (hostId ? ((await db.annotations.get(hostId)) ?? null) : null),
    [hostId]
  );
  const selectAnnotationFromPanel = useSelectAnnotationFromPanel();

  // helpers

  const isZone = annotation?.hostPart?.kind === HOST_PART_KIND_ZONE;
  const hostLabel = host?.label || hostFallbackS;

  // handlers

  const handleSelectHost = () => {
    if (!host || host.deletedAt) return;
    // raw row: its point refs carry no position to zoom to
    selectAnnotationFromPanel({ ...host, points: [] });
  };

  // render

  if (!isHostPart) return null;
  return (
    <Box sx={{ borderTop: "1px solid", borderColor: "panel.border" }}>
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          bgcolor: "panel.sectionBg",
          borderBottom: "1px solid",
          borderColor: "panel.border",
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {titleS}
        </Typography>
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1.5,
          py: 1,
          bgcolor: "background.paper",
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" noWrap>
            {`${isZone ? zoneS : segmentS} « ${hostLabel} »`}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block" }}
          >
            {helperS}
          </Typography>
          {/* The host lies under the part: Tab walks the selection to it
              (pick stack of the last click, InteractionLayer). */}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block" }}
          >
            {tabHintS}
          </Typography>
        </Box>
        <Button
          size="small"
          onClick={handleSelectHost}
          disabled={!host || Boolean(host.deletedAt)}
          sx={{ flexShrink: 0, textTransform: "none" }}
        >
          {selectS}
        </Button>
      </Box>
    </Box>
  );
}
