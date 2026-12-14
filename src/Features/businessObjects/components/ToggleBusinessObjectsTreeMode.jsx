import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { AccountTreeOutlined, FormatListBulleted } from "@mui/icons-material";

// Display mode toggle of the business-objects tree, at the right of its
// search field: children of the level only (drill-down buttons on the rows)
// | every descendant, indented. `dense`: smaller buttons (popper).
export default function ToggleBusinessObjectsTreeMode({
  mode,
  onModeChange,
  dense = false,
}) {
  // strings

  const childrenS = "Enfants uniquement";
  const descendantsS = "Tous les descendants";

  // helpers

  const buttonSx = dense ? { px: 0.5, py: 0 } : { px: 1 };
  const iconSx = { fontSize: dense ? 16 : 18 };

  // handlers

  function handleModeChange(_e, value) {
    if (value) onModeChange(value);
  }

  // render

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={mode}
      onChange={handleModeChange}
      sx={{ flexShrink: 0, bgcolor: "background.paper" }}
    >
      <ToggleButton value="CHILDREN" sx={buttonSx} title={childrenS}>
        <AccountTreeOutlined sx={iconSx} />
      </ToggleButton>
      <ToggleButton value="DESCENDANTS" sx={buttonSx} title={descendantsS}>
        <FormatListBulleted sx={iconSx} />
      </ToggleButton>
    </ToggleButtonGroup>
  );
}
