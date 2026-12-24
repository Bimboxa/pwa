import { useDispatch } from "react-redux";

import {
  setOpenDialogCreateCommentListing,
  setSelectedCommentListingId,
} from "../commentsSlice";

import { Box, List, ListItemButton, Tooltip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import Add from "@mui/icons-material/Add";

import AvatarListing from "Features/listings/components/AvatarListing";
import ButtonCountPill from "Features/popperMapListings/components/ButtonCountPill";

import useCommentCountsByListingId from "../hooks/useCommentCountsByListingId";

import bandButtonSx from "Features/popperMapListings/utils/bandButtonSx";
import activeListingCardSx from "Features/popperMapListings/utils/activeListingCardSx";

// Listings block of the infos (left panel of the Infos module and "Infos"
// side of the popper), same look as the listings block of a business-objects
// module (BandActiveBusinessObjectListing): the "Listes d'infos" header with
// its "+" (new listing, `canEdit`), then the infos listings of the scope as
// rows — avatar, name, infos count. The displayed listing is the white
// accent card, right above the infos card it belongs to. Click = display the
// listing.
const PANEL_MAX_HEIGHT = 240;

export default function SectionCommentListings({
  commentListings,
  selectedListing,
  canEdit = false,
}) {
  const dispatch = useDispatch();

  // strings

  const listingsS = "Listes d'infos";
  const addListingS = "Nouvelle liste d'infos";
  const listingFallbackS = "Infos";

  // data

  const countsByListingId = useCommentCountsByListingId(commentListings);

  // helpers

  const accent = "secondary.main";

  // render

  return (
    <Box sx={{ bgcolor: "background.default", pb: 1 }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 1.5,
          pr: 1,
          py: 0.5,
          minHeight: 36,
        }}
      >
        <Typography
          variant="caption"
          noWrap
          sx={{
            flex: 1,
            minWidth: 0,
            fontWeight: 600,
            color: "panel.textMuted",
          }}
        >
          {listingsS}
        </Typography>
        {canEdit && (
          <Tooltip title={addListingS} arrow placement="top">
            <Box
              component="button"
              onClick={() => dispatch(setOpenDialogCreateCommentListing(true))}
              sx={bandButtonSx}
            >
              <Add sx={{ fontSize: 18 }} />
            </Box>
          </Tooltip>
        )}
      </Box>

      <List
        dense
        disablePadding
        sx={{
          maxHeight: PANEL_MAX_HEIGHT,
          overflow: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 0.25,
        }}
      >
        {commentListings.map((listing) => {
          const selected = listing.id === selectedListing?.id;
          const count = countsByListingId[listing.id] ?? 0;
          return (
            <ListItemButton
              key={listing.id}
              onClick={() => dispatch(setSelectedCommentListingId(listing.id))}
              sx={{
                flexShrink: 0,
                gap: 1,
                mx: 1,
                pl: 1,
                pr: 1,
                py: 0.5,
                borderRadius: 2,
                borderLeft: "3px solid",
                borderLeftColor: selected ? accent : "transparent",
                bgcolor: "transparent",
                ...(selected && activeListingCardSx(accent)),
                "&:hover": {
                  bgcolor: (theme) =>
                    selected
                      ? alpha(theme.palette.secondary.main, 0.06)
                      : theme.palette.action.hover,
                },
                "&.Mui-focusVisible": {
                  bgcolor: selected ? "background.paper" : "transparent",
                },
              }}
            >
              <AvatarListing
                listing={listing}
                size={28}
                variant={selected ? "selected" : count ? "visible" : "muted"}
              />
              <Typography
                variant="body2"
                noWrap
                sx={{
                  flex: 1,
                  minWidth: 0,
                  fontWeight: selected ? 700 : 400,
                  color: selected ? accent : "text.primary",
                }}
              >
                {listing.name || listingFallbackS}
              </Typography>
              <ButtonCountPill count={count} accent={accent} />
            </ListItemButton>
          );
        })}
      </List>
    </Box>
  );
}
