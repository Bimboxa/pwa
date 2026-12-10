import { IconButton } from "@mui/material";
import { Lock as LockIcon, RestartAlt as ResetIcon } from "@mui/icons-material";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import getAnnotationBandConfig, {
  hasOwnBandValue,
  isBandLocked,
} from "Features/annotations/utils/getAnnotationBandConfig";

import FieldBandCompact from "./FieldBandCompact";

// strings

const lockedS = "Verrouillé par le gabarit";
const resetS = "Réinitialiser (hériter du gabarit)";

// Per-annotation "Bande" of a STRIP: band style (filled / strokes at
// 45° · 90° · 135° / dots) and the "outward" switch.
// Unset keys are inherited from the template at read time
// (getAnnotationBandConfig).
export default function FieldAnnotationBand({ annotation, overrideFields }) {
  // data

  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const locked = isBandLocked(overrideFields);
  // Locked: the template's `band` wins over the row's, as rendered.
  const templateBand = (
    annotation?.annotationTemplateProps ?? annotation?.annotationTemplate
  )?.band;
  const config = getAnnotationBandConfig(
    locked && templateBand ? { band: templateBand } : annotation
  );
  const isOwn = !locked && hasOwnBandValue(annotation);

  // handlers

  // Own keys only: the untouched ones keep following the template.
  async function handleChange(changes) {
    if (!annotation?.id) return;
    await updateAnnotation({
      id: annotation.id,
      band: { ...(annotation.band ?? {}), ...changes },
    });
  }

  async function handleReset() {
    if (!annotation?.id) return;
    await updateAnnotation({ id: annotation.id, band: null });
  }

  // render

  return (
    <FieldBandCompact
      config={config}
      onChange={handleChange}
      disabled={locked}
      endAction={
        locked ? (
          <LockIcon
            fontSize="small"
            titleAccess={lockedS}
            sx={{ color: "text.disabled" }}
          />
        ) : isOwn ? (
          <IconButton size="small" onClick={handleReset} title={resetS}>
            <ResetIcon fontSize="small" />
          </IconButton>
        ) : null
      }
    />
  );
}
