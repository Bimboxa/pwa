import { Box, IconButton, Typography } from "@mui/material";
import {
  Lock as LockIcon,
  LockOpen as LockOpenIcon,
} from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import FieldAnnotationHeight from "./FieldAnnotationHeight";

import {
  RECTANGLE_LOCK_WIDTH_KEY,
  RECTANGLE_LOCK_HEIGHT_KEY,
  RECTANGLE_LOCK_KEYS,
} from "Features/rectangles/utils/getRectangleSizeLocks";

// strings

const titleS = "Dimensions";
const lockTitleS = "Verrouiller les dimensions pour le gabarit";

// Dimensions of a RECTANGLE template: Lx / Ly in metres, ONE padlock for
// both. Locked = driven by the template for every annotation; unlocked =
// default values at placement (see getRectangleSizeLocks).
const ROWS = [
  { key: "width", label: "Lx" },
  { key: "height", label: "Ly" },
];

export default function FieldAnnotationTemplateRectangleSize({
  templateId,
  size,
  onChange,
  overrideFields,
  onOverrideFieldsChange,
}) {
  // helpers

  const current = Array.isArray(overrideFields) ? overrideFields : [];
  // The lock reads closed only when BOTH dimensions are locked; a partial
  // lock written by the former per-dimension padlocks is completed on click.
  const locked =
    current.includes("size") ||
    (current.includes(RECTANGLE_LOCK_WIDTH_KEY) &&
      current.includes(RECTANGLE_LOCK_HEIGHT_KEY));

  // handlers

  function handleDimChange(key, value) {
    onChange({ ...(size ?? {}), [key]: value });
  }

  function handleToggleLock() {
    const others = current.filter((f) => !RECTANGLE_LOCK_KEYS.includes(f));
    onOverrideFieldsChange(
      locked
        ? others
        : [...others, RECTANGLE_LOCK_WIDTH_KEY, RECTANGLE_LOCK_HEIGHT_KEY]
    );
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", mb: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {titleS}
        </Typography>
        <IconButton
          size="small"
          onClick={handleToggleLock}
          title={lockTitleS}
          sx={{ color: locked ? "primary.main" : "text.disabled" }}
        >
          {locked ? (
            <LockIcon fontSize="small" />
          ) : (
            <LockOpenIcon fontSize="small" />
          )}
        </IconButton>
      </Box>
      {ROWS.map(({ key, label }) => (
        <Box key={key} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {label}
          </Typography>
          <FieldAnnotationHeight
            annotation={{ id: templateId, [key]: size?.[key] }}
            field={key}
            label=""
            onChange={(updated) => handleDimChange(key, updated[key])}
          />
        </Box>
      ))}
    </WhiteSectionGeneric>
  );
}
