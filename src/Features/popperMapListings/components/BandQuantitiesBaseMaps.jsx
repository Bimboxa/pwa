import { Box, Chip, Tooltip, Typography } from "@mui/material";

// ---------------------------------------------------------------------------
// BandQuantitiesBaseMaps — single line of small chips under the header of
// an annotations panel (poppers and docked Dessin panel): the base maps
// taking part in the displayed quantities, i.e. those whose annotations
// badge is on in the base maps list. `baseMaps`: [{id, name}]
// (useQuantitiesBaseMaps). The line scrolls sideways rather than wrapping.
// ---------------------------------------------------------------------------

export default function BandQuantitiesBaseMaps({ baseMaps, sx }) {
  // strings

  const tooltipS = "Fonds de plan pris en compte dans les quantités";
  const emptyS = "Aucun fond de plan pris en compte";

  // render

  return (
    <Tooltip title={tooltipS} arrow placement="right" enterDelay={600}>
      <Box
        // Inside the popper the surroundings may be a drag handle.
        onMouseDown={(e) => e.stopPropagation()}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          flexShrink: 0,
          px: 1,
          py: 0.5,
          overflowX: "auto",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
          bgcolor: "background.default",
          ...sx,
        }}
      >
        {baseMaps?.length > 0 ? (
          baseMaps.map(({ id, name }) => (
            <Chip
              key={id}
              label={name}
              size="small"
              variant="outlined"
              sx={{
                flexShrink: 0,
                height: 18,
                maxWidth: 160,
                fontSize: 11,
                bgcolor: "background.paper",
                "& .MuiChip-label": { px: 0.75 },
              }}
            />
          ))
        ) : (
          <Typography
            variant="caption"
            noWrap
            sx={{ color: "panel.textMuted", fontStyle: "italic" }}
          >
            {emptyS}
          </Typography>
        )}
      </Box>
    </Tooltip>
  );
}
