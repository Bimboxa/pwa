import { Box, Tooltip, Typography } from "@mui/material";
import { ChevronLeft } from "@mui/icons-material";

import bandButtonSx from "Features/popperMapListings/utils/bandButtonSx";

// Level band of the business-objects tree (Krnet TreeList "scope bar"),
// shown once the tree is drilled into an object: the back button (one level
// up) and the current level — the parent object's label over the path
// "listing / ancestors…". The root level has no band (the listing name is on
// the host card); the display mode toggle sits beside the search field
// (ToggleBusinessObjectsTreeMode).
export default function BandBusinessObjectsTreeScope({
  title,
  subtitle,
  onBack,
}) {
  // strings

  const backS = "Niveau supérieur";

  // render

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        pl: onBack ? 1 : 1.5,
        pr: 1,
        py: 0.75,
        bgcolor: "panel.sectionBg",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      {onBack && (
        <Tooltip title={backS} arrow placement="top">
          <Box component="button" onClick={onBack} sx={bandButtonSx}>
            <ChevronLeft sx={{ fontSize: 20 }} />
          </Box>
        </Tooltip>
      )}

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="subtitle2"
          noWrap
          sx={{ fontWeight: 700, textTransform: "uppercase", lineHeight: 1.2 }}
        >
          {title}
        </Typography>
        {subtitle && (
          <Typography
            variant="caption"
            noWrap
            sx={{ display: "block", color: "panel.textMuted", lineHeight: 1.2 }}
          >
            {subtitle}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
