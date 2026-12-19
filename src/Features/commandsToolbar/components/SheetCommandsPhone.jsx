import { useCallback, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  selectCommandsDialogOpen,
  selectShortcutCommandKeys,
  setCommandsDialogOpen,
  toggleShortcutCommand,
} from "../commandsToolbarSlice";

import { Box, ButtonBase, Chip, Typography } from "@mui/material";
import { PushPin } from "@mui/icons-material";

import CommandButton from "./CommandButton";
import CommandMenuContext from "./CommandMenuContext";
import CommandSlot from "./CommandSlot";
import DrawerPhone from "Features/layout/components/DrawerPhone";
import SearchBar from "Features/search/components/SearchBar";
import { COMMANDS_BY_KEY } from "../commands";
import { getToolbarSections } from "../constants/toolbarLayout";
import { DRAWING_COMMAND, hasCommandTag } from "../constants/commandTags";
import toSlotItem from "../utils/toSlotItem";

function normalize(text) {
  return (text ?? "")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// ---------------------------------------------------------------------------
// SheetCommandsPhone — the « Toutes les commandes » sheet of the phone layout
// (the phone counterpart of DialogCommands, opened by the same redux flag):
// every command of the module, by section of constants/toolbarLayout.js, as
// runnable tiles (same CommandSlot / CommandMenuContext rendering as the
// right-click menu, so the popup commands work too). « Épingler » switches
// the tiles to pin mode: a tap adds / removes the command from the dock.
// ---------------------------------------------------------------------------
export default function SheetCommandsPhone({ ctx, deps, anchorEl }) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Toutes les commandes";
  const searchS = "Rechercher une commande";
  const pinS = "Épingler";
  const pinHelpS =
    "Touchez une commande pour l\u2019ajouter à la barre ou l\u2019en retirer.";
  const noCommandS = "Aucune commande";

  // data

  const open = useSelector(selectCommandsDialogOpen);
  const shortcutKeys = useSelector(selectShortcutCommandKeys);

  // state

  const [searchText, setSearchText] = useState("");
  const [pinMode, setPinMode] = useState(false);

  // helpers

  const closeSheet = useCallback(() => {
    dispatch(setCommandsDialogOpen(false));
  }, [dispatch]);

  const renderItem = useCallback(
    ({ commandKey, label, icon, enabled, active, reason, onClick }) => {
      const pinnable = Boolean(COMMANDS_BY_KEY[commandKey]);
      const pinned = shortcutKeys.includes(commandKey);
      const disabled = pinMode ? !pinnable : !enabled;
      return (
        <ButtonBase
          key={commandKey}
          disabled={disabled}
          title={!enabled && reason ? reason : undefined}
          onClick={
            pinMode
              ? () => dispatch(toggleShortcutCommand(commandKey))
              : onClick
          }
          sx={{
            position: "relative",
            minHeight: 76,
            px: 0.5,
            py: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-start",
            gap: 0.5,
            borderRadius: 2,
            border: "1px solid",
            borderColor: active ? "secondary.main" : "divider",
            bgcolor: active ? "secondary.main" : "background.paper",
            color: active ? "secondary.contrastText" : "text.primary",
            opacity: disabled ? 0.4 : 1,
            "& .MuiSvgIcon-root": { fontSize: 22 },
          }}
        >
          <Box
            sx={{
              height: 24,
              display: "flex",
              alignItems: "center",
              color: active ? "inherit" : "secondary.main",
            }}
          >
            {icon}
          </Box>
          <Typography
            sx={{
              fontSize: 11,
              lineHeight: "13px",
              fontWeight: 600,
              textAlign: "center",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {label}
          </Typography>
          {pinned && (
            <PushPin
              sx={{
                position: "absolute",
                top: 4,
                right: 4,
                fontSize: "12px !important",
                color: active ? "inherit" : "secondary.main",
              }}
            />
          )}
        </ButtonBase>
      );
    },
    [dispatch, pinMode, shortcutKeys]
  );

  const menuCtx = useMemo(
    () => ({
      variant: "menu",
      anchorEl,
      closeMenu: closeSheet,
      accentIcons: true,
      renderItem,
    }),
    [anchorEl, closeSheet, renderItem]
  );

  // sections → visible, search-filtered items
  const query = normalize(searchText.trim());
  const sections = open
    ? getToolbarSections(ctx.viewerKey)
        .map((section) => {
          const keys = section.entries.flatMap((entry) => {
            if (typeof entry === "string") return [entry];
            if (entry?.type === "group") return entry.commandKeys;
            return [];
          });
          const items = keys
            .map((key) => COMMANDS_BY_KEY[key])
            .filter(Boolean)
            // 3D on a phone is for consultation: no drawing command there
            .filter(
              (command) =>
                !(ctx.isThreedEditor && hasCommandTag(command, DRAWING_COMMAND))
            )
            .map((command) => toSlotItem(command, ctx, deps))
            .filter((item) => !item.state?.hidden)
            .filter((item) => !query || normalize(item.label).includes(query));
          return { ...section, items };
        })
        .filter((section) => section.items.length > 0)
    : [];

  // render

  // A command with variants (Ouverture, Coupe face…): one tile per variant.
  function renderTiles(item) {
    const variants = pinMode ? null : item.command.variants?.(ctx);
    if (!variants?.length) {
      return <CommandSlot key={item.key} item={item} ctx={ctx} deps={deps} />;
    }
    const activeVariant = item.command.getActiveVariant?.(ctx) ?? null;
    return variants.map((variant) => (
      <CommandButton
        key={`${item.key}::${variant.key}`}
        commandKey={`${item.key}::${variant.key}`}
        label={`${item.label} — ${variant.label}`}
        Icon={variant.Icon}
        icon={variant.icon}
        state={{
          ...item.state,
          active: Boolean(
            item.state.active && activeVariant?.key === variant.key
          ),
        }}
        onClick={() => item.command.run?.(ctx, deps, variant.key)}
      />
    ));
  }

  return (
    <DrawerPhone open={open} onClose={closeSheet} title={titleS}>
      <Box
        sx={{
          px: 2,
          py: 1,
          display: "flex",
          alignItems: "center",
          gap: 1,
          flexShrink: 0,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <SearchBar
            value={searchText}
            onChange={setSearchText}
            placeholder={searchS}
          />
        </Box>
        <Chip
          icon={<PushPin />}
          label={pinS}
          color={pinMode ? "secondary" : "default"}
          variant={pinMode ? "filled" : "outlined"}
          onClick={() => setPinMode((value) => !value)}
          sx={{ height: 40, borderRadius: 999, px: 0.5 }}
        />
      </Box>
      {pinMode && (
        <Typography
          variant="caption"
          sx={{ px: 2, pb: 1, color: "text.secondary" }}
        >
          {pinHelpS}
        </Typography>
      )}
      <Box
        sx={{ px: 2, pb: 3, display: "flex", flexDirection: "column", gap: 2 }}
      >
        {sections.length === 0 && (
          <Typography
            variant="body2"
            sx={{ color: "text.secondary", textAlign: "center", mt: 3 }}
          >
            {noCommandS}
          </Typography>
        )}
        <CommandMenuContext.Provider value={menuCtx}>
          {sections.map((section) => (
            <Box key={section.key}>
              <Typography
                variant="caption"
                sx={{ color: "text.secondary", fontWeight: 600 }}
              >
                {section.label}
              </Typography>
              <Box
                sx={{
                  mt: 0.75,
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))",
                  gap: 1,
                }}
              >
                {section.items.map(renderTiles)}
              </Box>
            </Box>
          ))}
        </CommandMenuContext.Provider>
      </Box>
    </DrawerPhone>
  );
}
