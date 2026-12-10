import { useDispatch, useSelector } from "react-redux";

import {
  setCompact,
  setListingsPanelExpanded,
} from "../popperMapListingsSlice";

import { ToggleButton, ToggleButtonGroup, Tooltip } from "@mui/material";
import UnfoldLess from "@mui/icons-material/UnfoldLess";
import UnfoldMore from "@mui/icons-material/UnfoldMore";
import ViewHeadline from "@mui/icons-material/ViewHeadline";

import { storeListingsDisplayModeInLocalStorage } from "../services/listingsDisplayModeLocalStorage";

// ---------------------------------------------------------------------------
// ToggleListingsDisplayMode — display mode of the listings, in the "Listes
// d'annotations" header (BandActiveListing):
// - COLLAPSED: the listings selector is folded, the active listing shows as
//   a band above its templates;
// - EXPANDED: the listings selector is unfolded (SectionPopperListings);
// - COMPACT (`showCompact`): no selector — every listing at once, each with
//   its annotation templates under it.
// Derived from two redux flags (popperMapListings.compact and
// .listingsPanelExpanded), so the selector state is found back when leaving
// the compact mode from another surface. The picked mode is the user's
// preference, kept in localStorage (COMPACT by default).
// ---------------------------------------------------------------------------

export default function ToggleListingsDisplayMode({ showCompact = false }) {
  const dispatch = useDispatch();

  // strings

  const collapsedS = "Sélecteur de listes replié";
  const expandedS = "Sélecteur de listes déployé";
  const compactS = "Compact : tous les gabarits, par liste";

  // data

  const compact = useSelector((s) => s.popperMapListings.compact);
  const expanded = useSelector(
    (s) => s.popperMapListings.listingsPanelExpanded
  );

  // helpers

  const options = [
    { value: "COLLAPSED", label: collapsedS, Icon: UnfoldLess },
    { value: "EXPANDED", label: expandedS, Icon: UnfoldMore },
    ...(showCompact
      ? [{ value: "COMPACT", label: compactS, Icon: ViewHeadline }]
      : []),
  ];
  const value =
    showCompact && compact ? "COMPACT" : expanded ? "EXPANDED" : "COLLAPSED";

  // handlers

  function handleChange(e, nextValue) {
    e.stopPropagation();
    if (!nextValue) return;
    storeListingsDisplayModeInLocalStorage(nextValue);
    if (nextValue === "COMPACT") {
      dispatch(setCompact(true));
      return;
    }
    if (showCompact) dispatch(setCompact(false));
    dispatch(setListingsPanelExpanded(nextValue === "EXPANDED"));
  }

  // render

  return (
    <ToggleButtonGroup
      value={value}
      exclusive
      size="small"
      // Inside the popper the surroundings may be a drag handle.
      onMouseDown={(e) => e.stopPropagation()}
      onChange={handleChange}
      sx={{ flexShrink: 0, bgcolor: "background.paper" }}
    >
      {options.map(({ value, label, Icon }) => (
        <Tooltip key={value} title={label} arrow placement="top">
          <ToggleButton
            value={value}
            aria-label={label}
            sx={{ width: 28, height: 28, p: 0 }}
          >
            <Icon sx={{ fontSize: 18 }} />
          </ToggleButton>
        </Tooltip>
      ))}
    </ToggleButtonGroup>
  );
}
