import { useEffect, useRef, useState } from "react";

import { Box, Button, ButtonBase, Chip, Typography } from "@mui/material";
import { Add, CheckCircle, Map as MapIcon } from "@mui/icons-material";

import DrawerPhone from "Features/layout/components/DrawerPhone";

import getBaseMapDisplayName from "../utils/getBaseMapDisplayName";

const ALL_KEY = "__ALL__";

function getThumbnail(baseMap) {
  return typeof baseMap.getThumbnail === "function"
    ? baseMap.getThumbnail()
    : (baseMap.image?.thumbnail ?? null);
}

function CardBaseMap({ baseMap, selected, cardRef, onClick }) {
  const thumbnail = getThumbnail(baseMap);
  const { label: name, isPlaceholder } = getBaseMapDisplayName(baseMap);

  return (
    <ButtonBase
      ref={cardRef}
      onClick={onClick}
      aria-pressed={selected}
      sx={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        minWidth: 0,
        borderRadius: 2,
        overflow: "hidden",
        bgcolor: "background.paper",
        border: "2px solid",
        borderColor: selected ? "secondary.main" : "divider",
        textAlign: "left",
      }}
    >
      <Box
        sx={{
          width: 1,
          aspectRatio: "4 / 3",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: "grey.100",
        }}
      >
        {thumbnail ? (
          <Box
            component="img"
            src={thumbnail}
            alt=""
            loading="lazy"
            sx={{ width: 1, height: 1, objectFit: "contain" }}
          />
        ) : (
          <MapIcon sx={{ fontSize: 40, color: "grey.400" }} />
        )}
      </Box>
      <Typography
        variant="body2"
        sx={{
          px: 1,
          py: 0.75,
          minHeight: 48,
          fontWeight: selected ? 600 : 400,
          fontStyle: isPlaceholder ? "italic" : "normal",
          lineHeight: 1.25,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
          wordBreak: "break-word",
        }}
      >
        {name}
      </Typography>
      {selected && (
        <CheckCircle
          sx={{
            position: "absolute",
            top: 6,
            right: 6,
            fontSize: 22,
            color: "secondary.main",
            bgcolor: "background.paper",
            borderRadius: "50%",
          }}
        />
      )}
    </ButtonBase>
  );
}

// Base map selector of the phone layout, in place of the popover of the top
// bar pill (BaseMapSelectorInMapEditorV2, which owns the groups): a sheet
// with the folders as chips (a filter, one tap) over a grid of thumbnail
// cards — large touch targets, one tap selects the base map and closes the
// sheet. Opened on the folder of the displayed base map, scrolled to its
// card.
export default function SheetBaseMapsPhone({
  open,
  onClose,
  groups,
  selectedBaseMapId,
  onSelect,
  onCreate,
}) {
  // strings

  const titleS = "Fonds de plan";
  const allS = "Tous";
  const createS = "Nouveau fond de plan";
  const emptyS = "Aucun fond de plan dans ce projet.";

  // state

  const [folderKey, setFolderKey] = useState(ALL_KEY);
  const selectedCardRef = useRef(null);

  // helpers

  const selectedGroupId =
    groups.find((group) =>
      group.baseMaps.some((baseMap) => baseMap.id === selectedBaseMapId)
    )?.listing.id ?? null;
  const showFolders = groups.length > 1;
  const activeKey = groups.some((group) => group.listing.id === folderKey)
    ? folderKey
    : ALL_KEY;
  const shownGroups =
    activeKey === ALL_KEY
      ? groups
      : groups.filter((group) => group.listing.id === activeKey);

  // effects

  // Each opening starts on the folder of the displayed base map, its card in
  // view (once the sheet has slid in).
  useEffect(() => {
    if (!open) return undefined;
    setFolderKey(selectedGroupId ?? ALL_KEY);
    const timeout = setTimeout(() => {
      selectedCardRef.current?.scrollIntoView({ block: "center" });
    }, 250);
    return () => clearTimeout(timeout);
    // only on opening: the selection closes the sheet anyway
  }, [open]);

  // render

  return (
    <DrawerPhone open={open} onClose={onClose} title={titleS}>
      {showFolders && (
        <Box
          sx={{
            display: "flex",
            gap: 1,
            px: 1.5,
            py: 1,
            flexShrink: 0,
            overflowX: "auto",
            position: "sticky",
            top: 0,
            zIndex: 1,
            bgcolor: "background.paper",
            borderBottom: "1px solid",
            borderColor: "divider",
            // the chips scroll, without a scrollbar eating the height
            scrollbarWidth: "none",
            "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          {[{ id: ALL_KEY, name: allS }, ...groups.map((g) => g.listing)].map(
            (folder) => (
              <Chip
                key={folder.id}
                label={folder.name}
                color={folder.id === activeKey ? "secondary" : "default"}
                variant={folder.id === activeKey ? "filled" : "outlined"}
                onClick={() => setFolderKey(folder.id)}
                sx={{ height: 36, borderRadius: 18, fontSize: 14 }}
              />
            )
          )}
        </Box>
      )}
      <Box sx={{ flex: 1, px: 1.5, pb: 1.5, bgcolor: "grey.50" }}>
        {groups.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
            {emptyS}
          </Typography>
        )}
        {shownGroups.map((group) => (
          <Box key={group.listing.id}>
            {showFolders && activeKey === ALL_KEY && (
              <Typography
                variant="caption"
                sx={{
                  display: "block",
                  pt: 1.5,
                  color: "text.secondary",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                }}
              >
                {group.listing.name}
              </Typography>
            )}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                gap: 1.5,
                pt: 1.5,
              }}
            >
              {group.baseMaps.map((baseMap) => {
                const selected = baseMap.id === selectedBaseMapId;
                return (
                  <CardBaseMap
                    key={baseMap.id}
                    baseMap={baseMap}
                    selected={selected}
                    cardRef={selected ? selectedCardRef : undefined}
                    onClick={() => onSelect(baseMap)}
                  />
                );
              })}
            </Box>
          </Box>
        ))}
      </Box>
      <Box
        sx={{
          p: 1.5,
          flexShrink: 0,
          position: "sticky",
          bottom: 0,
          bgcolor: "background.paper",
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Button
          fullWidth
          variant="outlined"
          color="secondary"
          startIcon={<Add />}
          onClick={onCreate}
          sx={{ minHeight: 44 }}
        >
          {createS}
        </Button>
      </Box>
    </DrawerPhone>
  );
}
