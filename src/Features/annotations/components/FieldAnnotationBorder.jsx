import { IconButton } from "@mui/material";
import { Lock as LockIcon, RestartAlt as ResetIcon } from "@mui/icons-material";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import getAnnotationBorderConfig, {
  hasOwnBorderValue,
  isBorderLocked,
} from "Features/annotations/utils/getAnnotationBorderConfig";

import FieldBorderCompact from "./FieldBorderCompact";

// strings

const lockedS = "Verrouillé par le gabarit";
const resetS = "Réinitialiser (hériter du gabarit)";

// Per-annotation "Bordure" of a surface (POLYGON / RECTANGLE): line style
// (none / solid / dashed), colour and width; none = the default contour.
// Unset keys are inherited from the template at read time
// (getAnnotationBorderConfig).
export default function FieldAnnotationBorder({ annotation, overrideFields }) {
  // data

  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const locked = isBorderLocked(overrideFields);
  // Locked: the template's `border` wins over the row's, as rendered.
  const templateBorder = (
    annotation?.annotationTemplateProps ?? annotation?.annotationTemplate
  )?.border;
  const config = getAnnotationBorderConfig(
    locked && templateBorder ? { border: templateBorder } : annotation
  );
  const isOwn = !locked && hasOwnBorderValue(annotation);

  // handlers

  // Own keys only: the untouched ones keep following the template.
  async function handleChange(changes) {
    if (!annotation?.id) return;
    await updateAnnotation({
      id: annotation.id,
      border: { ...(annotation.border ?? {}), ...changes },
    });
  }

  async function handleReset() {
    if (!annotation?.id) return;
    await updateAnnotation({ id: annotation.id, border: null });
  }

  // render

  return (
    <FieldBorderCompact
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
