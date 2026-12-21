import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";
import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerListingsUpdate } from "Features/listings/listingsSlice";

import {
  Box,
  Button,
  IconButton,
  InputBase,
  Tooltip,
  Typography,
} from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import FavoriteIcon from "@mui/icons-material/Favorite";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";

import useBaseMapFavorites from "../hooks/useBaseMapFavorites";
import useEnsureBaseMapListing from "Features/baseMaps/hooks/useEnsureBaseMapListing";
import useUserEmail from "Features/auth/hooks/useUserEmail";

import createBaseMapFromFavoriteService from "../services/createBaseMapFromFavoriteService";
import {
  deleteBaseMapFavorite,
  renameBaseMapFavorite,
} from "../services/baseMapFavoritesDb";
import { notifyLocalChange } from "Features/remoteScopeConfigurations/services/localChangeTracker";

const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;

// « Favoris » of the base map creation section: the favorite base maps of the
// device (name editable in place, removable). « Créer » adds the base map to
// the target folder with its annotations and NEW listings, in one database
// write (createBaseMapFromFavoriteService), then shows it.
// Mounted only while open.
export default function DialogCreateBaseMapFromFavorite({
  listing,
  onClose,
  onCreated,
}) {
  const dispatch = useDispatch();

  // strings

  const titleS = "Fonds de plan favoris";
  const emptyS =
    "Aucun favori. Le cœur de la barre de commandes ajoute le fond de plan affiché aux favoris.";
  const createS = "Créer";
  const deleteS = "Retirer des favoris";
  const noScopeS = "Sélectionnez un plan de repérage";
  const errorS = "Le fond de plan n'a pas pu être créé";
  const createdS = "Fond de plan créé depuis le favori";

  // data

  const favorites = useBaseMapFavorites();
  const ensureBaseMapListing = useEnsureBaseMapListing();
  const { value: createdBy } = useUserEmail();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);

  // state

  const [loadingId, setLoadingId] = useState(null);
  const [nameDrafts, setNameDrafts] = useState({});

  // helpers

  const getName = (favorite) => nameDrafts[favorite.id] ?? favorite.name;

  function getCountsLabel(favorite) {
    const counts = favorite.counts ?? {};
    return [
      plural(counts.annotations ?? 0, "annotation", "annotations"),
      plural(counts.annotationTemplates ?? 0, "gabarit", "gabarits"),
      plural(counts.listings ?? 0, "liste", "listes"),
    ].join(" · ");
  }

  // handlers

  function handleNameChange(favorite, value) {
    setNameDrafts((drafts) => ({ ...drafts, [favorite.id]: value }));
  }

  async function handleNameCommit(favorite) {
    const draft = nameDrafts[favorite.id];
    if (draft == null) return;
    if (draft.trim() && draft.trim() !== favorite.name) {
      await renameBaseMapFavorite(favorite.id, draft);
    }
    setNameDrafts((drafts) => {
      const next = { ...drafts };
      delete next[favorite.id];
      return next;
    });
  }

  async function handleCreate(favorite) {
    if (loadingId) return;
    if (!scopeId || !projectId) {
      dispatch(setToaster({ message: noScopeS, isError: true }));
      return;
    }
    setLoadingId(favorite.id);
    try {
      // base maps folder: created first when the project has none yet
      const baseMapsListing = await ensureBaseMapListing({ listing });
      const result = baseMapsListing
        ? await createBaseMapFromFavoriteService({
            favoriteId: favorite.id,
            name: getName(favorite),
            projectId,
            scopeId,
            baseMapsListing,
            createdBy,
          })
        : null;
      if (!result) {
        dispatch(setToaster({ message: errorS, isError: true }));
        return;
      }
      // one refresh of each consumer, after the single write
      dispatch(triggerEntitiesTableUpdate("baseMaps"));
      dispatch(triggerBaseMapsUpdate());
      dispatch(triggerListingsUpdate());
      dispatch(triggerAnnotationsUpdate());
      dispatch(setSelectedMainBaseMapId(result.baseMapId));
      notifyLocalChange();
      dispatch(setToaster({ message: createdS }));
      onCreated?.({ id: result.baseMapId });
      onClose?.();
    } catch (error) {
      console.error("[DialogCreateBaseMapFromFavorite] create failed", error);
      dispatch(setToaster({ message: errorS, isError: true }));
    } finally {
      setLoadingId(null);
    }
  }

  // render

  return (
    <DialogGeneric open onClose={onClose} title={titleS} width={520}>
      <BoxFlexVStretch sx={{ p: 2, gap: 1, overflow: "auto", maxHeight: 520 }}>
        {favorites?.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        )}
        {(favorites ?? []).map((favorite) => (
          <Box
            key={favorite.id}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              p: 1,
              borderRadius: 2,
              border: "1px solid",
              borderColor: "divider",
            }}
          >
            <Box
              sx={{
                width: 72,
                height: 54,
                flexShrink: 0,
                borderRadius: 1,
                overflow: "hidden",
                bgcolor: "action.hover",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {typeof favorite.thumbnail === "string" ? (
                <Box
                  component="img"
                  src={favorite.thumbnail}
                  alt=""
                  sx={{ width: 1, height: 1, objectFit: "cover" }}
                />
              ) : (
                <FavoriteIcon
                  fontSize="small"
                  sx={{ color: "text.disabled" }}
                />
              )}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <InputBase
                value={getName(favorite)}
                onChange={(e) => handleNameChange(favorite, e.target.value)}
                onBlur={() => handleNameCommit(favorite)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.target.blur();
                }}
                fullWidth
                sx={{ fontSize: 14, fontWeight: 600 }}
              />
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                sx={{ display: "block" }}
              >
                {getCountsLabel(favorite)}
              </Typography>
            </Box>
            <Tooltip title={deleteS}>
              <span>
                <IconButton
                  size="small"
                  onClick={() => deleteBaseMapFavorite(favorite.id)}
                  disabled={Boolean(loadingId)}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Button
              variant="contained"
              color="secondary"
              size="small"
              onClick={() => handleCreate(favorite)}
              disabled={Boolean(loadingId) || !getName(favorite).trim()}
              loading={loadingId === favorite.id}
            >
              {createS}
            </Button>
          </Box>
        ))}
      </BoxFlexVStretch>
    </DialogGeneric>
  );
}
