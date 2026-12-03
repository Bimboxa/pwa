import { Box, Typography, Button, Switch } from "@mui/material";
import { Lock as LockIcon } from "@mui/icons-material";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import getAnnotationBorderConfig, {
  hasOwnBorderValue,
  isBorderLocked,
} from "Features/annotations/utils/getAnnotationBorderConfig";

import FieldsBorder from "./FieldsBorder";

// strings

const titleS = "Bordure";
const inheritedS = "Hérité du gabarit";
const lockedS = "Verrouillé par le gabarit";
const resetS = "Réinit.";

// Per-annotation "Bordure" of a surface (POLYGON / RECTANGLE): contour colour
// and width, off = the default contour. Unset keys are inherited from the
// template at read time (getAnnotationBorderConfig).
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

  function handleEnabledChange(e) {
    handleChange({ enabled: e.target.checked });
  }

  async function handleReset() {
    if (!annotation?.id) return;
    await updateAnnotation({ id: annotation.id, border: null });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ width: 1, display: "flex", flexDirection: "column", gap: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
            {titleS}
          </Typography>
          <Switch
            size="small"
            checked={config.enabled}
            onChange={handleEnabledChange}
            disabled={locked}
          />
          {locked ? (
            <LockIcon
              fontSize="small"
              titleAccess={lockedS}
              sx={{ color: "text.disabled" }}
            />
          ) : isOwn ? (
            <Button size="small" onClick={handleReset}>
              {resetS}
            </Button>
          ) : (
            <Typography variant="caption" color="text.secondary">
              {inheritedS}
            </Typography>
          )}
        </Box>

        {config.enabled && (
          <FieldsBorder
            config={config}
            onChange={handleChange}
            disabled={locked}
          />
        )}
      </Box>
    </WhiteSectionGeneric>
  );
}
