import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { AccountTreeOutlined, FormatListBulleted } from "@mui/icons-material";

// Display mode toggle of the business-objects tree, at the right of its
// search field: children of the level only (drill-down buttons on the rows)
// | every descendant, indented.
export default function ToggleBusinessObjectsTreeMode({ mode, onModeChange }) {
  // strings

  const childrenS = "Enfants uniquement";
  const descendantsS = "Tous les descendants";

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
      <ToggleButton value="CHILDREN" sx={{ px: 1 }} title={childrenS}>
        <AccountTreeOutlined sx={{ fontSize: 18 }} />
      </ToggleButton>
      <ToggleButton value="DESCENDANTS" sx={{ px: 1 }} title={descendantsS}>
        <FormatListBulleted sx={{ fontSize: 18 }} />
      </ToggleButton>
    </ToggleButtonGroup>
  );
}
