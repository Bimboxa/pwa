import { IconButton } from "@mui/material";
import { Lock as LockIcon, RestartAlt as ResetIcon } from "@mui/icons-material";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import getAnnotationTerminationConfig, {
  hasOwnTerminationValue,
  isTerminationLocked,
} from "Features/annotations/utils/getAnnotationTerminationConfig";

import FieldTerminationCompact from "./FieldTerminationCompact";

// strings

const lockedS = "Verrouillé par le gabarit";
const resetS = "Réinitialiser (hériter du gabarit)";

// Per-annotation "Terminaison" of a POINT: none (regular point) / hatch
// / dots.
// Unset keys are inherited from the template at read time
// (getAnnotationTerminationConfig).
export default function FieldAnnotationTermination({
  annotation,
  overrideFields,
}) {
  // data

  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const locked = isTerminationLocked(overrideFields);
  // Locked: the template's `termination` wins over the row's, as rendered.
  const templateTermination = (
    annotation?.annotationTemplateProps ?? annotation?.annotationTemplate
  )?.termination;
  const config = getAnnotationTerminationConfig(
    locked && templateTermination
      ? { termination: templateTermination }
      : annotation
  );
  const isOwn = !locked && hasOwnTerminationValue(annotation);

  // handlers

  // Own keys only: the untouched ones keep following the template.
  async function handleChange(changes) {
    if (!annotation?.id) return;
    await updateAnnotation({
      id: annotation.id,
      termination: { ...(annotation.termination ?? {}), ...changes },
    });
  }

  async function handleReset() {
    if (!annotation?.id) return;
    await updateAnnotation({ id: annotation.id, termination: null });
  }

  // render

  return (
    <FieldTerminationCompact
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
