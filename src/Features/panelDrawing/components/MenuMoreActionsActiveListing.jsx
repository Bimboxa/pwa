import { useState } from "react";
import PropTypes from "prop-types";
import { useDispatch } from "react-redux";

import { setSelectedListingId } from "Features/listings/listingsSlice";

import {
  Box,
  Typography,
  Menu,
  MenuItem,
  Divider,
  ListItemIcon,
  ListItemText,
  Switch,
} from "@mui/material";
import Edit from "@mui/icons-material/Edit";
import Star from "@mui/icons-material/Star";
import StarBorder from "@mui/icons-material/StarBorder";
import ContentCopy from "@mui/icons-material/ContentCopy";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import DeleteSweep from "@mui/icons-material/DeleteSweep";
import LinkOff from "@mui/icons-material/LinkOff";
import AutoAwesome from "@mui/icons-material/AutoAwesome";
import SmartToyOutlined from "@mui/icons-material/SmartToyOutlined";

import DialogDeleteRessource from "Features/layout/components/DialogDeleteRessource";
import DialogRenameListing from "Features/listings/components/DialogRenameListing";
import DialogDeleteUnusedAnnotationTemplates from "Features/annotations/components/DialogDeleteUnusedAnnotationTemplates";
import DialogAutoDetection from "Features/aiSessions/components/DialogAutoDetection";
import useAssistantRelayConfig from "Features/assistantRelay/hooks/useAssistantRelayConfig";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import useDeleteListing from "Features/listings/hooks/useDeleteListing";
import useUpdateListing from "Features/listings/hooks/useUpdateListing";
import useListingById from "Features/listings/hooks/useListingById";
import useCreateListings from "Features/listings/hooks/useCreateListings";
import useFavoriteListings from "Features/listings/hooks/useFavoriteListings";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useCanEditRecord from "App/hooks/useCanEditRecord";
import useLinkedListings from "Features/listings/hooks/useLinkedListings";
import useUnlinkListingFromScope from "Features/listings/hooks/useUnlinkListingFromScope";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import { OwnershipError } from "App/db/ownership";

// ---------------------------------------------------------------------------
// MenuMoreActionsActiveListing — "..." menu of the active-listing field:
// rename (dialog), favorites toggle, duplicate, delete unused templates (of
// this listing only, the listing is kept), delete, and the "Prompt IA"
// switch (listing.promptIaEnabled, same flag as the listing properties
// panel — the menu stays open on toggle). Duplicate / delete mirror
// IconButtonMoreActionsListing.
// The dialogs outlive the menu: a host may reset `listing` to null when the
// menu closes (SectionPopperListings keeps it in the same state as the
// anchor), so the listing targeted by a dialog is frozen on the menu click
// (targetListing) instead of being read from the prop at confirm time.
// ---------------------------------------------------------------------------

export default function MenuMoreActionsActiveListing({
  anchorEl,
  onClose,
  listing,
}) {
  const dispatch = useDispatch();

  // strings

  const renameS = "Renommer";
  const addFavoriteS = "Ajouter aux favoris";
  const removeFavoriteS = "Retirer des favoris";
  const duplicateS = "Dupliquer";
  const deleteUnusedTemplatesS = "Supprimer les gabarits non utilisés";
  const deleteS = "Supprimer la liste";
  const enablePromptIaS = "Activer le prompt IA";
  const autoDetectionS = "Détection auto";

  // data

  const appConfig = useAppConfig();
  const scopeS = appConfig?.strings?.scope?.nameSingular ?? "plan de repérage";
  // Listing linked from another scope: the only action is unlinking it (its
  // content is edited from the source scope).
  const { isLinkedListing, getSourceScope } = useLinkedListings();
  const unlinkListing = useUnlinkListingFromScope();
  const linked = isLinkedListing(listing?.id);
  const sourceScopeName = linked ? getSourceScope(listing?.id)?.name : null;
  const unlinkS = `Retirer du ${scopeS}`;
  const fromS = sourceScopeName ? `Depuis ${sourceScopeName}` : null;

  const relayConfig = useAssistantRelayConfig();
  const { isReadOnly } = useReadOnlyScope();
  const deleteListing = useDeleteListing();
  const updateListing = useUpdateListing();
  // Live record: a host may hand a snapshot of the listing (see below), the
  // switch must follow the stored flag.
  const liveListing = useListingById(listing?.id);
  const createListings = useCreateListings();
  const { canEditRecord, guardEditRecord } = useCanEditRecord();
  const { isFavorite, toggleFavorite } = useFavoriteListings();
  // Favorites store the listing WITH its templates (see useFavoriteListings).
  const annotationTemplates = useAnnotationTemplates({
    filterByListingId: listing?.id,
    sortByOrder: true,
  });

  // state

  const [openRename, setOpenRename] = useState(false);
  const [openDelete, setOpenDelete] = useState(false);
  const [openDeleteUnused, setOpenDeleteUnused] = useState(false);
  const [openAutoDetection, setOpenAutoDetection] = useState(false);
  // Listing frozen when a dialog opens (see header comment).
  const [targetListing, setTargetListing] = useState(null);

  // helpers

  const favorite = isFavorite(listing?.id);
  const dialogListing = targetListing ?? listing;
  // Prompt IA: drawing lists only (same rule as PanelPropertiesListingV2).
  const showPromptIa = liveListing?.entityModel?.type === "LOCATED_ENTITY";
  const promptIaEnabled = Boolean(liveListing?.promptIaEnabled);
  // "Détection auto" (AI session run by the relay): drawing lists only, when
  // the relay is enabled for the organisation and the scope is writable.
  const showAutoDetection =
    showPromptIa &&
    Boolean(relayConfig?.enabled && relayConfig?.relayBaseUrl) &&
    !isReadOnly;

  const closeRename = () => {
    setOpenRename(false);
    setTargetListing(null);
  };
  const closeDeleteUnused = () => {
    setOpenDeleteUnused(false);
    setTargetListing(null);
  };
  const closeAutoDetection = () => {
    setOpenAutoDetection(false);
    setTargetListing(null);
  };
  const closeDelete = () => {
    setOpenDelete(false);
    setTargetListing(null);
  };

  // handlers

  const handleRename = () => {
    setTargetListing(listing);
    onClose();
    setOpenRename(true);
  };

  const handleAutoDetection = () => {
    setTargetListing(liveListing?.id ? liveListing : listing);
    onClose();
    setOpenAutoDetection(true);
  };

  const handleToggleFavorite = () => {
    toggleFavorite({ listing, annotationTemplates });
    onClose();
  };

  const handleDuplicate = async () => {
    onClose();
    const { id, ...listingData } = listing;
    void id;
    const newListing = {
      ...listingData,
      name: (listing.name ?? "") + " (copie)",
    };
    const created = await createListings({
      listings: [newListing],
      scope: { id: listing.scopeId, projectId: listing.projectId },
    });
    if (created?.[0]?.id) {
      dispatch(setSelectedListingId(created[0].id));
    }
  };

  const handleDeleteUnusedTemplates = () => {
    setTargetListing(listing);
    onClose();
    if (!guardEditRecord(listing)) return;
    setOpenDeleteUnused(true);
  };

  const handleDelete = () => {
    setTargetListing(listing);
    onClose();
    if (!guardEditRecord(listing)) return;
    setOpenDelete(true);
  };

  const handleTogglePromptIa = async () => {
    await updateListing({
      id: listing.id,
      promptIaEnabled: !promptIaEnabled,
    });
  };

  const handleUnlink = async () => {
    onClose();
    await unlinkListing(listing?.id);
  };

  // render

  return (
    <>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={onClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              minWidth: 220,
              borderRadius: 2,
              border: "1px solid",
              borderColor: "panel.border",
              mt: 0.5,
            },
          },
        }}
      >
        {/* Listing name header */}
        <Box
          sx={{
            px: 2,
            py: 1,
            borderBottom: "1px solid",
            borderColor: "panel.border",
          }}
        >
          <Typography
            variant="body2"
            noWrap
            sx={{ fontWeight: 600, color: "panel.textMuted" }}
          >
            {listing?.name ?? listing?.label ?? "Liste"}
          </Typography>
          {fromS && (
            <Typography
              variant="caption"
              noWrap
              sx={{ display: "block", color: "listingFromOtherScope.main" }}
            >
              {fromS}
            </Typography>
          )}
        </Box>

        {linked ? (
          <MenuItem onClick={handleUnlink} sx={{ gap: 1, py: 0.75 }}>
            <ListItemIcon sx={{ minWidth: 28 }}>
              <LinkOff sx={{ fontSize: 18 }} />
            </ListItemIcon>
            <ListItemText primaryTypographyProps={{ variant: "body2" }}>
              {unlinkS}
            </ListItemText>
          </MenuItem>
        ) : (
          [
            <MenuItem
              key="rename"
              onClick={handleRename}
              sx={{ gap: 1, py: 0.75 }}
            >
              <ListItemIcon sx={{ minWidth: 28 }}>
                <Edit sx={{ fontSize: 18 }} />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                {renameS}
              </ListItemText>
            </MenuItem>,
            <MenuItem
              key="favorite"
              onClick={handleToggleFavorite}
              sx={{ gap: 1, py: 0.75 }}
            >
              <ListItemIcon sx={{ minWidth: 28 }}>
                {favorite ? (
                  <Star sx={{ fontSize: 18, color: "warning.main" }} />
                ) : (
                  <StarBorder sx={{ fontSize: 18 }} />
                )}
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                {favorite ? removeFavoriteS : addFavoriteS}
              </ListItemText>
            </MenuItem>,
            <MenuItem
              key="duplicate"
              onClick={handleDuplicate}
              sx={{ gap: 1, py: 0.75 }}
            >
              <ListItemIcon sx={{ minWidth: 28 }}>
                <ContentCopy sx={{ fontSize: 18 }} />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                {duplicateS}
              </ListItemText>
            </MenuItem>,
            <Divider key="divider" />,
            <MenuItem
              key="deleteUnusedTemplates"
              onClick={handleDeleteUnusedTemplates}
              disabled={!canEditRecord(listing)}
              sx={{ gap: 1, py: 0.75 }}
            >
              <ListItemIcon sx={{ minWidth: 28 }}>
                <DeleteSweep sx={{ fontSize: 18 }} />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                {deleteUnusedTemplatesS}
              </ListItemText>
            </MenuItem>,
            <MenuItem
              key="delete"
              onClick={handleDelete}
              disabled={!canEditRecord(listing)}
              sx={{ gap: 1, py: 0.75, color: "error.main" }}
            >
              <ListItemIcon sx={{ minWidth: 28 }}>
                <DeleteOutline sx={{ fontSize: 18, color: "error.main" }} />
              </ListItemIcon>
              <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                {deleteS}
              </ListItemText>
            </MenuItem>,
            showPromptIa && <Divider key="dividerPromptIa" />,
            showAutoDetection && (
              <MenuItem
                key="autoDetection"
                onClick={handleAutoDetection}
                sx={{ gap: 1, py: 0.75 }}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <AutoAwesome sx={{ fontSize: 18 }} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                  {autoDetectionS}
                </ListItemText>
              </MenuItem>
            ),
            showPromptIa && (
              <MenuItem
                key="promptIa"
                onClick={handleTogglePromptIa}
                disabled={!canEditRecord(listing)}
                sx={{ gap: 1, py: 0.75 }}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  <SmartToyOutlined sx={{ fontSize: 18 }} />
                </ListItemIcon>
                <ListItemText primaryTypographyProps={{ variant: "body2" }}>
                  {enablePromptIaS}
                </ListItemText>
                <Switch
                  size="small"
                  edge="end"
                  tabIndex={-1}
                  checked={promptIaEnabled}
                />
              </MenuItem>
            ),
          ]
        )}
      </Menu>

      {openRename && (
        <DialogRenameListing
          open={openRename}
          onClose={closeRename}
          listing={dialogListing}
        />
      )}

      {openDeleteUnused && (
        <DialogDeleteUnusedAnnotationTemplates
          open={openDeleteUnused}
          onClose={closeDeleteUnused}
          listingId={dialogListing?.id}
        />
      )}

      {openAutoDetection && (
        <DialogAutoDetection
          open={openAutoDetection}
          onClose={closeAutoDetection}
          listing={dialogListing}
        />
      )}

      <DialogDeleteRessource
        open={openDelete}
        onClose={closeDelete}
        onConfirmAsync={async () => {
          try {
            await deleteListing(dialogListing.id);
          } catch (error) {
            if (!(error instanceof OwnershipError)) throw error;
          }
          closeDelete();
        }}
      />
    </>
  );
}

MenuMoreActionsActiveListing.propTypes = {
  anchorEl: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  listing: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    label: PropTypes.string,
    scopeId: PropTypes.string,
    projectId: PropTypes.string,
  }),
};
