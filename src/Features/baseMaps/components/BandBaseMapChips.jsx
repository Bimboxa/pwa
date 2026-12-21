import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedItem } from "Features/selection/selectionSlice";

import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import {
  ChevronLeft as ScrollLeftIcon,
  ChevronRight as ScrollRightIcon,
} from "@mui/icons-material";

import useBaseMaps from "../hooks/useBaseMaps";
import useProjectBaseMapListings from "../hooks/useProjectBaseMapListings";

// ---------------------------------------------------------------------------
// BandBaseMapChips — top band of the edit toolbar of the selected base map
// (ToolbarEditBaseMap): the base maps of the scope as one horizontal line of
// chips, in the order of the base maps list (folder by folder, a thin
// separator between two folders). A click SELECTS the base map
// (`{ type: "BASE_MAP" }` selection item — the toolbar then edits that one);
// it never changes the main base map of the editor. Colours: the main base
// map is the dark chip, the selected one the secondary chip (dark with a
// secondary ring when it is both).
// The line scrolls horizontally (wheel included) and keeps the selected chip
// in view; while chips are out of the frame on one side, an arrow on that
// side scrolls the line towards them. Hidden while there is no other base
// map to switch to.
// ---------------------------------------------------------------------------

export default function BandBaseMapChips({ selectedBaseMapId }) {
  const dispatch = useDispatch();

  // strings

  const mainS = "Fond de plan principal";

  // data

  const mainBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  // Same content as the base maps list (SectionBaseMapsList).
  const includeBlocksBaseMaps = useSelector(
    (s) =>
      s.viewers.selectedViewerKey === "BASE_MAPS" ||
      s.viewers.selectedViewerKey === "SCOPE"
  );
  const { value: baseMaps = [] } = useBaseMaps(
    includeBlocksBaseMaps
      ? { includeBlocksBaseMaps: true }
      : { filterByBlocksContext: true }
  );
  const listings = useProjectBaseMapListings();

  // state

  const scrollRef = useRef(null);
  const selectedChipRef = useRef(null);
  // chips out of the frame on the left / on the right
  const [overflow, setOverflow] = useState({ left: false, right: false });

  // helpers

  // One group per folder, in the folders' order; then the base maps without
  // a (listed) folder, then the blocks base maps.
  const groups = useMemo(() => {
    const byListing = new Map();
    const blocks = [];
    for (const bm of baseMaps) {
      if (bm.isBlocksBaseMap) {
        blocks.push(bm);
        continue;
      }
      const key = bm.listingId ?? "__none__";
      if (!byListing.has(key)) byListing.set(key, []);
      byListing.get(key).push(bm);
    }
    const ordered = [];
    for (const listing of listings ?? []) {
      if (!byListing.has(listing.id)) continue;
      ordered.push({ id: listing.id, baseMaps: byListing.get(listing.id) });
      byListing.delete(listing.id);
    }
    for (const [key, bms] of byListing) {
      ordered.push({ id: key, baseMaps: bms });
    }
    if (blocks.length > 0) ordered.push({ id: "__blocks__", baseMaps: blocks });
    return ordered;
  }, [baseMaps, listings]);

  const count = groups.reduce((sum, group) => sum + group.baseMaps.length, 0);

  // effects

  // Keep the selected chip in view (selection made on the canvas, in the
  // list, or by a chip partly hidden).
  useEffect(() => {
    selectedChipRef.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [selectedBaseMapId, count]);

  // Arrows: follow the scroll position and the size of the line.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    updateOverflow();
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count, baseMaps]);

  // handlers

  function updateOverflow() {
    const el = scrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setOverflow((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }

  // One « page » of chips towards the hidden ones.
  function handleScrollBy(direction) {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(el.clientWidth - 80, 80),
      behavior: "smooth",
    });
  }

  function handleSelect(baseMap) {
    if (baseMap.id === selectedBaseMapId) return;
    dispatch(
      setSelectedItem({
        id: baseMap.id,
        type: "BASE_MAP",
        listingId: baseMap.listingId,
      })
    );
  }

  // Vertical wheel scrolls the line.
  function handleWheel(e) {
    const el = scrollRef.current;
    if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    el.scrollLeft += e.deltaY;
  }

  // render

  if (count < 2) return null;

  const arrows = [
    { key: "left", shown: overflow.left, direction: -1, Icon: ScrollLeftIcon },
    {
      key: "right",
      shown: overflow.right,
      direction: 1,
      Icon: ScrollRightIcon,
    },
  ];

  return (
    <Box
      onMouseDown={(e) => e.stopPropagation()}
      sx={{
        position: "relative",
        bgcolor: "action.hover",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      {/* Arrows over the edges, towards the chips out of the frame */}
      {arrows.map(
        ({ key, shown, direction, Icon }) =>
          shown && (
            <Box
              key={key}
              sx={{
                position: "absolute",
                top: 0,
                bottom: 0,
                [key]: 0,
                zIndex: 1,
                display: "flex",
                alignItems: "center",
                px: 0.25,
                // the chips fade out under the arrow
                [key === "left" ? "pr" : "pl"]: 1.5,
                background: (theme) =>
                  `linear-gradient(to ${key}, transparent, ${theme.palette.grey[100]} 45%)`,
              }}
            >
              <IconButton
                size="small"
                onClick={() => handleScrollBy(direction)}
                sx={{
                  p: 0.125,
                  bgcolor: "background.paper",
                  border: "1px solid",
                  borderColor: "divider",
                  "&:hover": { bgcolor: "background.paper" },
                }}
              >
                <Icon sx={{ fontSize: 16 }} />
              </IconButton>
            </Box>
          )
      )}
      <Box
        ref={scrollRef}
        onWheel={handleWheel}
        onScroll={updateOverflow}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 0.75,
          py: 0.75,
          overflowX: "auto",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        {groups.map((group, index) => (
          <Fragment key={group.id}>
            {index > 0 && (
              <Box
                sx={{
                  width: "1px",
                  height: 16,
                  flexShrink: 0,
                  mx: 0.25,
                  bgcolor: "divider",
                }}
              />
            )}
            {group.baseMaps.map((baseMap) => {
              const selected = baseMap.id === selectedBaseMapId;
              const isMain = baseMap.id === mainBaseMapId;
              const filled = selected || isMain;
              const chip = (
                <Box
                  ref={selected ? selectedChipRef : null}
                  role="button"
                  onClick={() => handleSelect(baseMap)}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                    flexShrink: 0,
                    maxWidth: 160,
                    px: 1,
                    py: 0.25,
                    borderRadius: "12px",
                    border: "1px solid",
                    borderColor: filled ? "transparent" : "divider",
                    // Main base map: the dark pill of its row of the base
                    // maps list / of the top bar selector. Selected one:
                    // secondary — a secondary ring around the dark pill
                    // when it is both.
                    bgcolor: isMain
                      ? "#252525"
                      : selected
                        ? "secondary.main"
                        : "background.paper",
                    color: isMain
                      ? "#ffffff"
                      : selected
                        ? "secondary.contrastText"
                        : "text.primary",
                    boxShadow: (theme) =>
                      isMain && selected
                        ? `0 0 0 2px ${theme.palette.secondary.main}`
                        : "none",
                    cursor: selected ? "default" : "pointer",
                    userSelect: "none",
                    transition: "0.15s",
                    "&:hover": {
                      borderColor: filled ? "transparent" : "text.secondary",
                    },
                  }}
                >
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{ fontWeight: filled ? 700 : 400, lineHeight: 1.5 }}
                  >
                    {baseMap.name}
                  </Typography>
                </Box>
              );
              return (
                <Tooltip
                  key={baseMap.id}
                  title={isMain ? mainS : ""}
                  disableInteractive
                >
                  {chip}
                </Tooltip>
              );
            })}
          </Fragment>
        ))}
      </Box>
    </Box>
  );
}
