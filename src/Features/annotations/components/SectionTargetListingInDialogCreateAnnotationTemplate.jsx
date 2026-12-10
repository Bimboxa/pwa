import { useState } from "react";

import {
  Box,
  ButtonBase,
  InputBase,
  Menu,
  MenuItem,
  Typography,
} from "@mui/material";
import { ExpandMore } from "@mui/icons-material";

// « À grouper dans » band on top of the template creation dialog (slightly greyed):
// the listing the new template is added to.
// - listingId set: a selector over `listings` to pick another one;
// - no listingId: the name of the listing created with the template
//   (`newListingName`, editable).
export default function SectionTargetListingInDialogCreateAnnotationTemplate({
  listings,
  listingId,
  onListingIdChange,
  newListingName,
  onNewListingNameChange,
  newListingPlaceholder,
}) {
  // strings

  const listS = "À grouper dans";
  const newListS = "Nouvelle liste";

  // state

  const [anchorEl, setAnchorEl] = useState(null);

  // helpers

  const listing = listings.find((l) => l.id === listingId);
  const fieldSx = {
    display: "flex",
    alignItems: "center",
    gap: 1,
    width: 1,
    height: 34,
    px: 1,
    border: "1px solid",
    borderColor: "divider",
    borderRadius: 1.5,
    bgcolor: "background.paper",
  };

  // handlers

  function handleSelect(id) {
    setAnchorEl(null);
    if (id !== listingId) onListingIdChange(id);
  }

  // render

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 2,
        py: 1,
        bgcolor: "action.selected",
        borderTop: "1px solid",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
        {listS}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {listing ? (
          <>
            <ButtonBase
              onClick={(e) => setAnchorEl(e.currentTarget)}
              title={listS}
              sx={fieldSx}
            >
              <Typography
                variant="body2"
                noWrap
                sx={{ flex: 1, textAlign: "left" }}
              >
                {listing.name}
              </Typography>
              <ExpandMore fontSize="small" sx={{ color: "text.secondary" }} />
            </ButtonBase>
            <Menu
              open={Boolean(anchorEl)}
              anchorEl={anchorEl}
              onClose={() => setAnchorEl(null)}
              slotProps={{
                paper: {
                  sx: { minWidth: anchorEl?.clientWidth, maxHeight: 320 },
                },
              }}
            >
              {listings.map((l) => (
                <MenuItem
                  key={l.id}
                  dense
                  selected={l.id === listingId}
                  onClick={() => handleSelect(l.id)}
                >
                  <Typography variant="body2" noWrap>
                    {l.name}
                  </Typography>
                </MenuItem>
              ))}
            </Menu>
          </>
        ) : (
          <Box sx={fieldSx}>
            <InputBase
              value={newListingName}
              onChange={(e) => onNewListingNameChange(e.target.value)}
              placeholder={newListingPlaceholder}
              sx={{ flex: 1, typography: "body2" }}
            />
            <Typography variant="caption" color="text.secondary" noWrap>
              {newListS}
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
}
