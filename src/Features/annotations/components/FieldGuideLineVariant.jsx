import { ToggleButton, ToggleButtonGroup } from "@mui/material";

import { GUIDE_LINE_VARIANTS } from "Features/annotations/utils/guideLineVariants";

// Variant selector of a guideLine: Pente / Escaliers / Portée (exclusive).
// `compact` (edit toolbar) uses the short labels and a tighter padding.
export default function FieldGuideLineVariant({
  value,
  onChange,
  compact = false,
}) {
  // handlers

  function handleChange(e, next) {
    // exclusive group: clicking the active button yields null → ignore.
    if (next && next !== value) onChange?.(next);
  }

  // render

  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      fullWidth={!compact}
      value={value}
      onChange={handleChange}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {GUIDE_LINE_VARIANTS.map((variant) => (
        <ToggleButton
          key={variant.key}
          value={variant.key}
          sx={{
            textTransform: "none",
            ...(compact && { py: 0, px: 0.75, fontSize: 12, lineHeight: 1.8 }),
          }}
        >
          {compact ? variant.shortLabel : variant.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
