import { ToggleButton } from "@mui/material";

// « Qté » toggle of the business-objects tree, next to its display mode
// toggle: on, only the rows having a quantity are shown, with their parents.
// `dense`: smaller button (popper).
export default function ToggleBusinessObjectsTreeQtyOnly({
  selected,
  onChange,
  dense = false,
}) {
  // strings

  const labelS = "Qté";
  const onS = "Afficher toutes les lignes";
  const offS = "Afficher uniquement les lignes avec des quantités";

  // render

  return (
    <ToggleButton
      value="QTY_ONLY"
      size="small"
      selected={selected}
      onChange={() => onChange(!selected)}
      title={selected ? onS : offS}
      sx={{
        flexShrink: 0,
        bgcolor: "background.paper",
        textTransform: "none",
        fontWeight: 600,
        lineHeight: 1,
        fontSize: dense ? 11 : 12,
        ...(dense ? { px: 0.75, py: 0 } : { px: 1 }),
      }}
    >
      {labelS}
    </ToggleButton>
  );
}
