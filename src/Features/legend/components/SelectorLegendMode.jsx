import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setLegendListingId } from "Features/viewers/viewersSlice";

import {
  Box,
  Divider,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
} from "@mui/material";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import FormatColorFill from "@mui/icons-material/FormatColorFill";
import Check from "@mui/icons-material/Check";

import ButtonBaseMapsGrid from "Features/baseMapsGrid/components/ButtonBaseMapsGrid";

import useBusinessObjectListings from "Features/businessObjects/hooks/useBusinessObjectListings";
import getBusinessObjectTypeOfListing from "Features/businessObjects/utils/getBusinessObjectTypeOfListing";

// Bottom bar selector of the LEGEND of the editors (2D and 3D): which colors
// / textures the annotations are drawn with.
// - « Matériaux »: their own colors (templates, 3D materials) — default;
// - one entry per business objects listing whose type carries a legend style
//   (feature legendStyle: quantities, ouvrages…): the annotations take the
//   color + texture of the objects of that listing they feed, superposed
//   when several objects share an annotation; the others get the look of
//   the annotations left out of a solo (ButtonSoloDimStyle).
// Hidden while the scope has no such listing. The button is "active" while
// a listing legend is displayed. Per-scope state: viewers.legendListingId.
export default function SelectorLegendMode() {
  const dispatch = useDispatch();

  // strings

  const title = "Légende des annotations";
  const ownS = "Matériaux";
  const ownHelperS = "Couleurs des gabarits";
  const listingsS = "Couleurs d'une liste";

  // data

  const legendListingId = useSelector((s) => s.viewers.legendListingId);
  const listings = useBusinessObjectListings();

  const legendListings = useMemo(
    () =>
      (listings ?? []).filter(
        (listing) =>
          getBusinessObjectTypeOfListing(listing).features?.legendStyle
      ),
    [listings]
  );
  const activeListing = legendListings.find((l) => l.id === legendListingId);

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);

  // effects — the saved listing is gone (deleted, other type): back to the
  // own colors. Waits for the listings to load.

  useEffect(() => {
    if (legendListingId && listings && !activeListing)
      dispatch(setLegendListingId(null));
  }, [legendListingId, listings, activeListing, dispatch]);

  // handlers

  function handleOpen(e) {
    setAnchorEl(e.currentTarget.closest(".MuiPaper-root") ?? e.currentTarget);
  }

  function handleClose() {
    setAnchorEl(null);
  }

  function handleSelect(listingId) {
    dispatch(setLegendListingId(listingId));
    handleClose();
  }

  // render

  if (legendListings.length === 0) return null;

  return (
    <>
      <ButtonBaseMapsGrid
        title={activeListing ? `${title} : ${activeListing.name}` : title}
        icon={activeListing ? <FormatColorFill /> : <PaletteOutlined />}
        active={Boolean(activeListing)}
        onClick={handleOpen}
      />
      <Menu
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: "top", horizontal: "left" }}
        transformOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        <MenuItem selected={!activeListing} onClick={() => handleSelect(null)}>
          <ListItemIcon>
            <PaletteOutlined fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary={ownS}
            secondary={ownHelperS}
            slotProps={{
              primary: { sx: { fontSize: 14 } },
              secondary: { sx: { fontSize: 12 } },
            }}
          />
        </MenuItem>
        <Divider />
        <ListSubheader sx={{ lineHeight: "28px", fontSize: 12 }}>
          {listingsS}
        </ListSubheader>
        {legendListings.map((listing) => {
          const selected = listing.id === legendListingId;
          return (
            <MenuItem
              key={listing.id}
              selected={selected}
              onClick={() => handleSelect(listing.id)}
            >
              <ListItemIcon>
                <FormatColorFill fontSize="small" />
              </ListItemIcon>
              <ListItemText>
                <Box component="span" sx={{ fontSize: 14 }}>
                  {listing.name}
                </Box>
              </ListItemText>
              {selected && <Check fontSize="small" sx={{ ml: 2 }} />}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
