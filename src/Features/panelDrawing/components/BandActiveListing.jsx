import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setHiddenListingsIds } from "Features/listings/listingsSlice";
import { Box, Tooltip, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";
import MoreHoriz from "@mui/icons-material/MoreHoriz";

import AvatarListing from "Features/listings/components/AvatarListing";
import DialogChooseListingSource from "Features/listings/components/DialogChooseListingSource";
import useLinkedListings from "Features/listings/hooks/useLinkedListings";
import SectionPopperListings from "Features/popperMapListings/components/SectionPopperListings";
import ButtonCountPill from "Features/popperMapListings/components/ButtonCountPill";
import ToggleListingsDisplayMode from "Features/popperMapListings/components/ToggleListingsDisplayMode";
import MenuMoreActionsActiveListing from "./MenuMoreActionsActiveListing";
import MenuMoreActionsListings from "./MenuMoreActionsListings";

import bandButtonSx from "Features/popperMapListings/utils/bandButtonSx";
import activeListingCardSx from "Features/popperMapListings/utils/activeListingCardSx";

// ---------------------------------------------------------------------------
// BandActiveListing — active listing block of the Dessin popper and of the
// docked Dessin panel (PanelDrawing), right under the header and above the
// templates of the active listing:
// 1. the "Listes d'annotations" header: the display mode toggle
//    (ToggleListingsDisplayMode: listings panel folded / unfolded, plus the
//    compact legend with `showCompact`), a "+" (new listing) and a "..."
//    menu (MenuMoreActionsListings: delete the unused templates of the
//    scope, only with `showMoreActions`). The listings panel
//    (SectionPopperListings: select, solo, show / hide, reorder, create)
//    shows between the header and the band — expanded by default;
// 2. the active listing band (highlighted like the selected base map row):
//    the listing avatar, its full name, the "..." menu and, at the end of the
//    row, its annotations count as a pill that toggles the listing visibility
//    (same badge as the base map selector of the top bar).
// The expanded state lives in redux (popperMapListings.listingsPanelExpanded)
// so it survives the popper remount between the 2D and 3D editors.
// `headerOnly` (compact mode of the popper): the header alone — the
// host lists every listing itself, there is no active listing to pick.
// With no listing at all, the header stays and the panel is the create CTA,
// in every display mode: the toggle and the "..." menu have nothing to act
// on, so they are hidden (`visibility`, not unmounted: the "+" keeps its
// place and nothing jumps when the first listing is created).
// ---------------------------------------------------------------------------

// The panel lives in the non-scrollable block of the popper, above the
// templates area: capped so a long list never pushes the templates out of
// sight.
const PANEL_MAX_HEIGHT = 240;

export default function BandActiveListing({
  listings,
  activeListing,
  countsByListingId,
  showAddListing = true,
  showCompact = false,
  headerOnly = false,
  showMoreActions = false,
}) {
  const dispatch = useDispatch();

  // strings

  const listingsS = "Listes d'annotations";
  const addListingS = "Nouvelle liste";
  const moreS = "Actions sur la liste active";
  const moreListingsS = "Plus d'actions";
  const hideListingS = "Masquer la liste";
  const showListingS = "Afficher la liste";

  // data

  const hiddenListingsIds = useSelector(
    (s) => s.listings.hiddenListingsIds || []
  );
  const expanded = useSelector(
    (s) => s.popperMapListings.listingsPanelExpanded
  );

  const { isLinkedListing } = useLinkedListings();

  // state

  const [moreMenuAnchor, setMoreMenuAnchor] = useState(null);
  const [listingsMenuAnchor, setListingsMenuAnchor] = useState(null);
  const [openCreateListing, setOpenCreateListing] = useState(false);

  // helpers

  const activeListingId = activeListing?.id;
  // No listing yet: the header stays ("+" only) and the panel shows its
  // create CTA whatever the display mode.
  const hasNoListing = !listings?.length;
  // Buttons with nothing to act on are hidden but keep their room. The
  // toggle stays in the compact mode (`headerOnly`), its only way out.
  const hiddenSx = { display: "flex", visibility: "hidden" };
  const hideToggle = hasNoListing && !headerOnly;
  const showListingsPanel = hasNoListing
    ? showAddListing || !headerOnly
    : expanded && !headerOnly;

  const activeCount = activeListingId
    ? (countsByListingId?.[activeListingId] ?? 0)
    : 0;
  const activeHidden = activeListingId
    ? hiddenListingsIds.includes(activeListingId)
    : false;
  const activeLinked = activeListingId
    ? isLinkedListing(activeListingId)
    : false;
  const accent = activeLinked ? "listingFromOtherScope.main" : "secondary.main";

  // handlers

  const toggleVisibility = (listingId) => {
    const isHidden = hiddenListingsIds.includes(listingId);
    dispatch(
      setHiddenListingsIds(
        isHidden
          ? hiddenListingsIds.filter((id) => id !== listingId)
          : [...hiddenListingsIds, listingId]
      )
    );
  };

  // render

  return (
    // Grey block on both hosts: with the listings panel collapsed, the
    // active band card sits on it (not on the white popper Paper, which
    // would show as a second white frame around the card).
    <Box sx={{ bgcolor: "background.default" }}>
      {/* "Listes" header: title, then the display mode toggle, the "+" and
          the "..." menu. */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          pl: 1.5,
          pr: 1,
          py: 0.5,
          userSelect: "none",
          // Same tinted background on both hosts (the docked panel's and
          // the white popper's): the header, the listings panel and the
          // templates area read as one grey block, on which the selected
          // listing and its templates stand out as white accent cards (no
          // rule between them).
          bgcolor: "background.default",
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

        <Box sx={hideToggle ? hiddenSx : { display: "flex" }}>
          <ToggleListingsDisplayMode showCompact={showCompact} />
        </Box>

        {showAddListing && (
          <Tooltip title={addListingS} arrow placement="top">
            <Box
              component="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenCreateListing(true);
              }}
              sx={bandButtonSx}
            >
              <Add sx={{ fontSize: 18 }} />
            </Box>
          </Tooltip>
        )}

        {showMoreActions && (
          <Tooltip title={moreListingsS} arrow placement="top">
            <Box
              component="button"
              onClick={(e) => setListingsMenuAnchor(e.currentTarget)}
              sx={{
                ...bandButtonSx,
                ...(listingsMenuAnchor && { bgcolor: "action.selected" }),
                ...(hasNoListing && { visibility: "hidden" }),
              }}
            >
              <MoreHoriz sx={{ fontSize: 18 }} />
            </Box>
          </Tooltip>
        )}
      </Box>

      {/* Listings panel, between the header and the active listing band. */}
      {showListingsPanel && (
        <Box
          sx={{
            maxHeight: PANEL_MAX_HEIGHT,
            overflow: "auto",
            bgcolor: "background.default",
          }}
        >
          <SectionPopperListings
            listings={listings}
            activeListing={activeListing}
            countsByListingId={countsByListingId}
            showAddListing={showAddListing}
          />
        </Box>
      )}

      {/* Active listing band: the same white accent card as the selected
          row of the expanded panel (activeListingCardSx — it stacks right
          above the templates card of the listing), listing avatar, full
          name in the accent (several lines rather than an ellipsis), the
          "..." menu button, then the annotations count pill toggling the
          listing visibility. Hidden while the listings panel is expanded:
          its selected row already shows the same. */}
      {activeListing && !expanded && !headerOnly && (
        /* Padding on a wrapper, not margins on the card: a bottom margin
           would collapse through the grey block and show the white Paper
           as a strip under the band. */
        <Box sx={{ p: 1 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              pl: 1,
              pr: 2,
              py: 0.75,
              ...activeListingCardSx(accent),
            }}
          >
            <AvatarListing
              listing={activeListing}
              size={28}
              variant="selected"
              linked={activeLinked}
            />
            <Typography
              variant="body2"
              sx={{
                flex: 1,
                minWidth: 0,
                overflowWrap: "anywhere",
                lineHeight: 1.25,
                fontWeight: 700,
                color: accent,
              }}
            >
              {activeListing.name ?? activeListing.label ?? "Liste"}
            </Typography>

            <Tooltip title={moreS} arrow placement="top">
              <Box
                component="button"
                onClick={(e) => setMoreMenuAnchor(e.currentTarget)}
                sx={{
                  ...bandButtonSx,
                  bgcolor: moreMenuAnchor ? "action.selected" : "action.hover",
                }}
              >
                <MoreHoriz sx={{ fontSize: 18 }} />
              </Box>
            </Tooltip>

            {/* Annotations count pill = listing visibility toggle (light
              transposition of the top bar base map badge). */}
            <ButtonCountPill
              count={activeCount}
              hidden={activeHidden}
              title={activeHidden ? showListingS : hideListingS}
              onClick={() => toggleVisibility(activeListing.id)}
              accent={accent}
            />
          </Box>
        </Box>
      )}

      <MenuMoreActionsActiveListing
        anchorEl={moreMenuAnchor}
        onClose={() => setMoreMenuAnchor(null)}
        listing={activeListing}
      />

      <MenuMoreActionsListings
        anchorEl={listingsMenuAnchor}
        onClose={() => setListingsMenuAnchor(null)}
      />

      {openCreateListing && (
        <DialogChooseListingSource
          open={openCreateListing}
          onClose={() => setOpenCreateListing(false)}
        />
      )}
    </Box>
  );
}
