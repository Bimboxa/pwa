import { useDispatch, useSelector } from "react-redux";

import { setTemplatePickEnabled } from "Features/mapEditor/mapEditorSlice";

import { Box, Paper, Switch, Typography } from "@mui/material";

import ShortcutBadge from "Features/smartDetect/components/ShortcutBadge";

import { TEMPLATELESS_LABEL } from "Features/annotations/utils/templatelessAnnotations";
import {
  TEMPLATE_PICK_HOTKEY,
  selectTemplatePickOffered,
} from "Features/mapEditor/utils/drawTemplatePick";

const TYPE_LABELS = { POLYLINE: "Ligne", POLYGON: "Surface", STRIP: "Bande" };

// ---------------------------------------------------------------------------
// SectionDrawingTemplatePick — « Gabarit » section of the drawing helper
// (SectionDrawingHelperContent), while a line / surface / pencil is drawn
// without template (2D). Switch on (G): the draft takes the template and the
// type of the annotation under the first click — e.g. to extend an existing
// annotation; off, it goes back to its default props
// (hooks/useDrawTemplatePick). Null otherwise.
// ---------------------------------------------------------------------------

export default function SectionDrawingTemplatePick() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Gabarit";
  const labelS = "Reprendre celui du 1er clic";
  const waitingS = "Placez le 1er point sur une annotation.";
  const noneS = "Aucune annotation sous le 1er clic.";

  // data

  const offered = useSelector(selectTemplatePickOffered);
  const enabled = useSelector((s) => s.mapEditor.templatePickEnabled);
  const source = useSelector((s) => s.mapEditor.templatePickSource);
  const hasFirstPoint = useSelector((s) => s.mapEditor.drawingHasFirstPoint);

  // helpers

  const sourceS = source
    ? [source.label ?? TEMPLATELESS_LABEL, TYPE_LABELS[source.type]]
        .filter(Boolean)
        .join(" · ")
    : hasFirstPoint
      ? noneS
      : waitingS;

  // render

  if (!offered) return null;

  return (
    <Paper
      variant="outlined"
      sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
    >
      <Typography
        variant="caption"
        sx={{
          display: "block",
          fontWeight: 700,
          fontSize: "0.7rem",
          textTransform: "uppercase",
          color: "text.secondary",
          letterSpacing: 0.5,
          mb: 0.25,
        }}
      >
        {titleS}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 0.5 }}>
        <Typography variant="body2" sx={{ flex: 1 }}>
          {labelS}
        </Typography>
        <ShortcutBadge>{TEMPLATE_PICK_HOTKEY}</ShortcutBadge>
        <Switch
          size="small"
          checked={Boolean(enabled)}
          onChange={(e) => dispatch(setTemplatePickEnabled(e.target.checked))}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          px: 0.5,
          opacity: source && !enabled ? 0.5 : 1,
        }}
      >
        {source && (
          <Box
            sx={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              flexShrink: 0,
              bgcolor: source.color ?? "text.disabled",
            }}
          />
        )}
        <Typography
          variant="caption"
          noWrap
          sx={{
            fontSize: "0.75rem",
            color: source ? "text.primary" : "text.secondary",
            fontWeight: source && enabled ? 600 : 400,
          }}
        >
          {sourceS}
        </Typography>
      </Box>
    </Paper>
  );
}
