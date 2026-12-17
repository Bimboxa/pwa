import { useLiveQuery } from "dexie-react-hooks";

import { Box, ButtonBase, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useSelectAnnotationFromPanel from "Features/panelDrawing/hooks/useSelectAnnotationFromPanel";

import db from "App/db/db";

import { HOST_PART_KIND_ZONE } from "../constants/hostPartConstants";
import isHostPartAnnotation from "../utils/isHostPartAnnotation";

// Properties panel of an annotation painted on a part of a host (2D brush,
// « Partie » target), first section of the panel: what the part is, then
// its host on a line of its own — template icon + name, a click selects the
// host. Self-hiding for any other annotation.
export default function SectionAnnotationHostPart({ annotation }) {
  // strings

  const titleS = "Partie peinte";
  const zoneS = "Zone reliée à son annotation hôte.";
  const segmentS = "Segment relié à son annotation hôte.";
  const hostFallbackS = "Annotation hôte";
  const hostTitleS = "Sélectionner l'annotation hôte";
  const helperS =
    "Sa géométrie suit l'annotation hôte : elle ne se modifie pas directement.";
  const tabHintS = "Raccourci clavier pour atteindre l'annotation hôte : Tab";

  // data

  const isHostPart = isHostPartAnnotation(annotation);
  const hostId = isHostPart ? annotation.autoCreatedFrom : null;
  const host = useLiveQuery(
    async () => (hostId ? ((await db.annotations.get(hostId)) ?? null) : null),
    [hostId]
  );
  const hostTemplateId = host?.annotationTemplateId ?? null;
  const hostTemplate = useLiveQuery(
    async () =>
      hostTemplateId
        ? ((await db.annotationTemplates.get(hostTemplateId)) ?? null)
        : null,
    [hostTemplateId]
  );
  const spriteImage = useAnnotationSpriteImage();
  const selectAnnotationFromPanel = useSelectAnnotationFromPanel();

  // helpers

  const isZone = annotation?.hostPart?.kind === HOST_PART_KIND_ZONE;
  const hostLabel = host?.label || hostTemplate?.label || hostFallbackS;
  const hostColor =
    hostTemplate?.fillColor || hostTemplate?.strokeColor || "#cccccc";
  const hostDisabled = !host || Boolean(host.deletedAt);

  // handlers

  const handleSelectHost = () => {
    if (!host || host.deletedAt) return;
    // raw row: its point refs carry no position to zoom to
    selectAnnotationFromPanel({ ...host, points: [] });
  };

  // render

  if (!isHostPart) return null;
  return (
    <Box sx={{ borderBottom: "1px solid", borderColor: "panel.border" }}>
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
          flexDirection: "column",
          gap: 1,
          px: 1.5,
          py: 1,
          bgcolor: "background.paper",
        }}
      >
        <Box>
          <Typography variant="body2">{isZone ? zoneS : segmentS}</Typography>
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
        {/* The host, on a line of its own: a click selects it. */}
        <ButtonBase
          onClick={handleSelectHost}
          disabled={hostDisabled}
          title={hostTitleS}
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            gap: 1,
            width: 1,
            p: 0.75,
            borderRadius: 1,
            border: "1px solid",
            borderColor: "divider",
            textAlign: "left",
            opacity: hostDisabled ? 0.5 : 1,
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
              borderRadius: 1.5,
              flexShrink: 0,
              bgcolor: alpha(hostColor, 0.2),
            }}
          >
            {hostTemplate && (
              <AnnotationTemplateIcon
                template={hostTemplate}
                size={18}
                spriteImage={spriteImage}
              />
            )}
          </Box>
          <Typography
            variant="body2"
            noWrap
            sx={{ fontWeight: 700, minWidth: 0 }}
          >
            {hostLabel}
          </Typography>
        </ButtonBase>
      </Box>
    </Box>
  );
}
