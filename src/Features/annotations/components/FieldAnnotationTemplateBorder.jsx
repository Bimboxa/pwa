import { Box, Typography, Button, IconButton, Switch } from "@mui/material";
import {
  Lock as LockIcon,
  LockOpen as LockOpenIcon,
} from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import getAnnotationBorderConfig, {
  BORDER_FIELDS,
  isBorderLocked,
} from "Features/annotations/utils/getAnnotationBorderConfig";

import FieldsBorder from "./FieldsBorder";

// strings

const titleS = "Bordure";
const lockTitleS = "Appliquer aux annotations déjà créées";
const resetS = "Réinit.";

// Template-level "Bordure" of a surface (POLYGON / RECTANGLE): contour colour
// and width, off = the default contour. A read-time default for the
// annotations without their own value; the padlock forces it on every one
// (getAnnotationBorderConfig).
export default function FieldAnnotationTemplateBorder({
  annotationTemplate,
  onChange,
  overrideFields,
  onOverrideFieldsChange,
}) {
  // helpers

  const config = getAnnotationBorderConfig(annotationTemplate);
  const showOverrides = typeof onOverrideFieldsChange === "function";
  const locked = isBorderLocked(overrideFields);

  // handlers

  function handleChange(changes) {
    onChange({
      ...annotationTemplate,
      border: { ...(annotationTemplate?.border ?? {}), ...changes },
    });
  }

  function handleEnabledChange(e) {
    handleChange({ enabled: e.target.checked });
  }

  function handleReset() {
    onChange({ ...annotationTemplate, border: null });
  }

  function handleToggleOverride() {
    const current = Array.isArray(overrideFields) ? [...overrideFields] : [];
    const next = locked
      ? current.filter((f) => !BORDER_FIELDS.includes(f))
      : Array.from(new Set([...current, ...BORDER_FIELDS]));
    onOverrideFieldsChange(next);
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
          />
          <Button size="small" onClick={handleReset}>
            {resetS}
          </Button>
          {showOverrides && (
            <IconButton
              size="small"
              onClick={handleToggleOverride}
              title={lockTitleS}
              sx={{ color: locked ? "primary.main" : "text.disabled" }}
            >
              {locked ? (
                <LockIcon fontSize="small" />
              ) : (
                <LockOpenIcon fontSize="small" />
              )}
            </IconButton>
          )}
        </Box>

        {config.enabled && (
          <FieldsBorder config={config} onChange={handleChange} />
        )}
      </Box>
    </WhiteSectionGeneric>
  );
}
