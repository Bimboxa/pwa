import { Box, Checkbox, Typography } from "@mui/material";

// Layers of a layered GLB (docs/threed/GLB_LAYERS.md), in the model drop
// dialog: one row per layer — the future annotation template — with its
// color and the number of elements (the future annotations). A layer can be
// left out of the import.
//
//   layers           [{ label, color, elementCount, skippedCount }]
//   uncheckedByIndex { [index]: true } — layers left out
export default function SectionGlbLayers({
  layers,
  uncheckedByIndex,
  onToggle,
  disabled,
}) {
  // strings

  const tooDenseS = "trop dense";
  const tooDensePluralS = "trop denses";

  // helpers

  const getCountLabel = ({ elementCount, skippedCount }) => {
    const countS = `${elementCount} ${elementCount > 1 ? "éléments" : "élément"}`;
    if (!skippedCount) return countS;
    return `${countS} · ${skippedCount} ${skippedCount > 1 ? tooDensePluralS : tooDenseS}`;
  };

  // render

  return (
    <Box
      sx={{
        mt: 1.5,
        maxHeight: 220,
        overflowY: "auto",
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
      }}
    >
      {layers.map((layer, index) => {
        const isEmpty = layer.elementCount === 0;
        const checked = !isEmpty && !uncheckedByIndex[index];
        return (
          <Box
            key={index}
            onClick={disabled || isEmpty ? undefined : () => onToggle?.(index)}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              pr: 1.5,
              cursor: disabled || isEmpty ? "default" : "pointer",
              opacity: isEmpty ? 0.5 : 1,
              "&:not(:last-of-type)": {
                borderBottom: 1,
                borderColor: "divider",
              },
            }}
          >
            <Checkbox
              size="small"
              checked={checked}
              disabled={disabled || isEmpty}
              sx={{ p: 0.75 }}
            />
            <Box
              sx={{
                width: 14,
                height: 14,
                flexShrink: 0,
                borderRadius: 0.5,
                border: 1,
                borderColor: "divider",
                bgcolor: layer.color,
              }}
            />
            <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
              {layer.label}
            </Typography>
            <Typography
              variant="caption"
              color="text.secondary"
              noWrap
              sx={{ flexShrink: 0 }}
            >
              {getCountLabel(layer)}
            </Typography>
          </Box>
        );
      })}
    </Box>
  );
}
