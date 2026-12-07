import { useEffect, useState } from "react";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import {
  Box,
  Button,
  InputAdornment,
  Switch,
  TextField,
  Typography,
} from "@mui/material";

import { CardPluginObjectSection } from "./BoxPluginObjectProperties";

import useAnnotationPluginObject from "../hooks/useAnnotationPluginObject";
import { getLocalFrame, normalizeFrameAngle } from "../utils/annotationLocalFrame";

// "Repère local" of a plugin object (template declared with
// `localFrame: true`): show / hide it on the plan, type its angle. Once
// shown, it is moved and turned by drag on the plan
// (LayerAnnotationLocalFrames2d). Self-hiding for every other annotation.
export default function SectionAnnotationLocalFrame({ annotation }) {
  // strings

  const titleS = "Repère local";
  const showS = "Afficher sur le plan";
  const angleS = "Angle de l'axe X";
  const helperVisibleS =
    "Sur le plan : glissez l'origine pour déplacer le repère, la poignée de l'axe X pour le tourner (Maj : pas de 15°).";
  const helperHiddenS = "0° : axe X horizontal vers la droite. Sens anti-horaire.";
  const recenterS = "Recentrer";

  // data

  const pluginObject = useAnnotationPluginObject(annotation);
  const updateAnnotation = useUpdateAnnotation();
  const frame = getLocalFrame(annotation);

  // state — the angle commits on blur / Enter

  const [draft, setDraft] = useState(String(frame.angle));
  useEffect(() => setDraft(String(frame.angle)), [frame.angle]);

  // handlers

  function update(changes) {
    updateAnnotation({
      id: annotation.id,
      localFrame: { ...frame, ...changes },
    });
  }

  function commitAngle() {
    const parsed = Number(String(draft).trim().replace(",", "."));
    const angle = normalizeFrameAngle(parsed);
    setDraft(String(angle));
    if (angle !== frame.angle) update({ angle });
  }

  // render

  if (!pluginObject?.localFrame) return null;

  return (
    <CardPluginObjectSection>
      <Typography variant="body2" sx={{ fontWeight: "bold", mb: 1 }}>
        {titleS}
      </Typography>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mb: 1.5,
        }}
      >
        <Typography variant="body2">{showS}</Typography>
        <Switch
          size="small"
          checked={frame.visible}
          onChange={(e) => update({ visible: e.target.checked })}
        />
      </Box>

      <TextField
        fullWidth
        size="small"
        label={angleS}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitAngle}
        onKeyDown={(e) => {
          // keep the editors' plain-letter hotkeys out of the field
          e.stopPropagation();
          if (e.key === "Enter") e.target.blur();
        }}
        helperText={frame.visible ? helperVisibleS : helperHiddenS}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: { inputMode: "decimal" },
          input: {
            endAdornment: <InputAdornment position="end">°</InputAdornment>,
          },
        }}
      />

      {frame.origin && (
        <Button
          size="small"
          sx={{ mt: 1, textTransform: "none" }}
          onClick={() => update({ origin: null })}
        >
          {recenterS}
        </Button>
      )}
    </CardPluginObjectSection>
  );
}
