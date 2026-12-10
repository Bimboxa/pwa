import {
  Box,
  Typography,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import { Block as NoneIcon } from "@mui/icons-material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import {
  TerminationHatchIcon,
  TerminationDotsIcon,
} from "./SupportSymbolIcons";

const NONE = "NONE";

const TERMINATION_OPTIONS = [
  { value: NONE, title: "Point simple", Icon: NoneIcon },
  { value: "HATCH", title: "Terminaison hachurée", Icon: TerminationHatchIcon },
  { value: "DOTS", title: "Terminaison à points", Icon: TerminationDotsIcon },
];

// Compact "Terminaison" editor of a POINT: none (regular point) / hatch /
// dots. The toggle drives `enabled` + `style`. Shared by the template form
// (FieldAnnotationTemplateTermination) and the annotation panel
// (FieldAnnotationTermination).
//
//   config: { enabled, style } (getAnnotationTerminationConfig)
//   onChange(changes)  — the changed keys only
//   disabled           — read-only (locked by the template)
//   endAction          — trailing node (padlock, reset…)
export default function FieldTerminationCompact({
  config,
  onChange,
  disabled = false,
  endAction,
}) {
  // strings

  const titleS = "Terminaison";

  // helpers

  const value = config.enabled ? config.style : NONE;

  // handlers

  function handleChange(e, newValue) {
    if (newValue === null) return;
    if (newValue === NONE) onChange({ enabled: false });
    else onChange({ enabled: true, style: newValue });
  }

  // render

  return (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
          {titleS}
        </Typography>

        <ToggleButtonGroup
          value={value}
          exclusive
          onChange={handleChange}
          size="small"
          disabled={disabled}
          sx={{
            flexShrink: 0,
            bgcolor: "action.hover",
            "& .MuiToggleButton-root": {
              border: "none",
              borderRadius: 1.5,
              px: 1,
              py: 0.5,
            },
          }}
        >
          {TERMINATION_OPTIONS.map(({ value: optionValue, title, Icon }) => (
            <ToggleButton key={optionValue} value={optionValue} title={title}>
              <Icon fontSize="small" />
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        {endAction}
      </Box>
    </WhiteSectionGeneric>
  );
}
