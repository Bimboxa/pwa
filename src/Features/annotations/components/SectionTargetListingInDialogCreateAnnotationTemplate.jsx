import { useState } from "react";

import {
  Box,
  ButtonBase,
  Divider,
  IconButton,
  InputBase,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography,
} from "@mui/material";
import { Add, ExpandMore } from "@mui/icons-material";

// « À grouper dans » band on top of the template creation dialog (slightly greyed):
// the listing the new template is added to.
// - listingId set: a selector over `listings` to pick another one, or
//   « Nouvelle liste » (last entry, sends a null listingId);
// - no listingId: the name of the listing created with the template
//   (`newListingName`, editable), with the same selector to go back to an
//   existing listing when there is one.
export default function SectionTargetListingInDialogCreateAnnotationTemplate({
  listings,
  listingId,
  onListingIdChange,
  newListingName,
  onNewListingNameChange,
  newListingPlaceholder,
  label,
}) {
  // strings

  const listS = label ?? "À grouper dans";
  const newListS = "Nouvelle liste";

  // state

  // menuAnchor: { el, width } — the menu is as wide as the field
  const [menuAnchor, setMenuAnchor] = useState(null);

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

  function handleOpenMenu(e, fieldEl) {
    setMenuAnchor({ el: fieldEl, width: fieldEl.clientWidth });
  }

  function handleSelect(id) {
    setMenuAnchor(null);
    if (id !== (listing?.id ?? null)) onListingIdChange(id);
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
          <ButtonBase
            onClick={(e) => handleOpenMenu(e, e.currentTarget)}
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
            {listings.length > 0 && (
              <IconButton
                size="small"
                title={listS}
                onClick={(e) =>
                  handleOpenMenu(e, e.currentTarget.parentElement)
                }
                sx={{ mr: -0.5, p: 0.25 }}
              >
                <ExpandMore fontSize="small" />
              </IconButton>
            )}
          </Box>
        )}
        <Menu
          open={Boolean(menuAnchor)}
          anchorEl={menuAnchor?.el}
          onClose={() => setMenuAnchor(null)}
          slotProps={{
            paper: { sx: { minWidth: menuAnchor?.width, maxHeight: 320 } },
          }}
        >
          {listings.map((l) => (
            <MenuItem
              key={l.id}
              dense
              selected={l.id === listing?.id}
              onClick={() => handleSelect(l.id)}
            >
              <Typography variant="body2" noWrap>
                {l.name}
              </Typography>
            </MenuItem>
          ))}
          <Divider />
          <MenuItem
            dense
            selected={!listing}
            onClick={() => handleSelect(null)}
          >
            <ListItemIcon sx={{ minWidth: "28px !important" }}>
              <Add fontSize="small" />
            </ListItemIcon>
            <Typography variant="body2" noWrap>
              {newListS}
            </Typography>
          </MenuItem>
        </Menu>
      </Box>
    </Box>
  );
}
