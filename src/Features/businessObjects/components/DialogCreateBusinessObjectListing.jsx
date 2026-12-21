import { useMemo, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setSelectedListingId } from "../businessObjectsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import DeleteOutline from "@mui/icons-material/DeleteOutline";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useCreateBusinessObjectListing from "../hooks/useCreateBusinessObjectListing";
import useCreateBusinessObjectListingFromLibrary from "../hooks/useCreateBusinessObjectListingFromLibrary";
import useFavoriteBusinessObjectListings from "../hooks/useFavoriteBusinessObjectListings";
import useBusinessObjectType from "../hooks/useBusinessObjectType";
import selectSelectedBusinessObjectTypeKey from "../utils/selectSelectedBusinessObjectTypeKey";
import BUSINESS_OBJECT_TYPES, {
  DEFAULT_BUSINESS_OBJECT_TYPE_KEY,
} from "../data/businessObjectTypesCatalog";

// Creation dialog of a business-object listing.
//
// The business object type of the new listing is implicit when the dialog is
// opened from a business-objects module (the module IS the type): the type
// selector only shows outside those modules — the listing viewer's empty
// state — where nothing else says which family the list belongs to. A caller
// may also pin the type with the `typeKey` prop. The "Localisation sur les
// plans" checkbox opts the listing into the main-location flow (off by
// default, see utils/canLocateBusinessObjects) — no checkbox for the types
// without `locate`. The file-driven creation (DialogPromptIaBusinessObjects)
// is no longer offered from this dialog.
//
// Starting point of the list (toggle under the title):
// - « Liste vide »: the listing alone;
// - « Bibliothèque »: an org library (appConfig.businessObjectsLibraries,
//   registry Data/<org>/businessObjectsLibraries.js);
// - « Mes favoris »: a list kept by « Ajouter aux favoris » in the "..." menu
//   of a listing (useFavoriteBusinessObjectListings, localStorage).
// Libraries and favorites share one shape and one creation path
// (useCreateBusinessObjectListingFromLibrary): rows + tag links applied to
// the templates of the Krto. Only those of the created type are listed.

const SOURCE_EMPTY = "EMPTY";
const SOURCE_LIBRARY = "LIBRARY";
const SOURCE_FAVORITES = "FAVORITES";

function getItemKey(source, item) {
  return source === SOURCE_FAVORITES ? item.sourceListingId : item.key;
}

export default function DialogCreateBusinessObjectListing({
  open,
  onClose,
  typeKey,
  onCreated,
}) {
  const dispatch = useDispatch();
  const createBusinessObjectListing = useCreateBusinessObjectListing();
  const createFromLibrary = useCreateBusinessObjectListingFromLibrary();

  // strings

  const nameS = "Nom";
  const typeS = "Type de liste";
  const canLocateS = "Localisation sur les plans";
  const canLocateCaptionS =
    "Les objets pourront être localisés sur les plans (une annotation principale par plan).";
  const cancelS = "Annuler";
  const createS = "Créer";
  const sourceEmptyS = "Liste vide";
  const sourceLibraryS = "Bibliothèque";
  const sourceFavoritesS = "Mes favoris";
  const noLibraryS = "Aucune bibliothèque pour ce type de liste.";
  const noFavoriteS =
    "Aucun favori pour ce type de liste. Ajoutez une liste à vos favoris depuis son menu « ... ».";
  const removeFavoriteS = "Retirer des favoris";
  const rowsCountS = (count) => `${count} ligne${count > 1 ? "s" : ""}`;
  const createdS = ({ count, linkedCount }) =>
    `Liste créée : ${rowsCountS(count)}${
      linkedCount > 0
        ? `, ${linkedCount} lien${linkedCount > 1 ? "s" : ""} par gabarit`
        : ""
    }`;

  // data

  const moduleTypeKey = useSelector(selectSelectedBusinessObjectTypeKey);
  const appConfig = useAppConfig();
  const libraries = appConfig?.businessObjectsLibraries;
  const { favoriteListings, removeFavorite } =
    useFavoriteBusinessObjectListings();

  // helpers — the type is fixed by the caller or by the selected module;
  // only a free type is selectable in the dialog.

  const fixedTypeKey = typeKey ?? moduleTypeKey ?? null;
  const showTypeSelector = !fixedTypeKey && BUSINESS_OBJECT_TYPES.length > 1;

  // state

  const [name, setName] = useState("");
  const [selectedTypeKey, setSelectedTypeKey] = useState(
    DEFAULT_BUSINESS_OBJECT_TYPE_KEY
  );
  const [canLocate, setCanLocate] = useState(null);
  const [source, setSource] = useState(SOURCE_EMPTY);
  const [selectedItemKey, setSelectedItemKey] = useState(null);
  const [busy, setBusy] = useState(false);

  // helpers

  const createdTypeKey = fixedTypeKey ?? selectedTypeKey;
  // strings resolved for the org (appConfig strings.businessObjectTypes)
  const createdType = useBusinessObjectType(createdTypeKey);
  const hasLocate = Boolean(createdType.features.locate);
  // A pinned type names the family in the title; a free one lets the
  // selector say it.
  const titleS = showTypeSelector
    ? "Nouvelle liste"
    : (createdType.strings.newListing ??
      `Nouvelle ${createdType.strings.listLabel.toLowerCase()}`);
  const canLocateBusinessObjects =
    hasLocate && (canLocate ?? Boolean(createdType.features.locateByDefault));

  // helpers — libraries / favorites of the created type

  const sourceItems = useMemo(() => {
    if (source === SOURCE_EMPTY) return [];
    const items = source === SOURCE_LIBRARY ? libraries : favoriteListings;
    return (items ?? []).filter(
      (item) =>
        (item.typeKey ?? DEFAULT_BUSINESS_OBJECT_TYPE_KEY) === createdTypeKey
    );
  }, [source, libraries, favoriteListings, createdTypeKey]);

  const selectedItem =
    sourceItems.find((item) => getItemKey(source, item) === selectedItemKey) ??
    null;
  const canCreate =
    Boolean(name) &&
    !busy &&
    (source === SOURCE_EMPTY || Boolean(selectedItem));

  // handlers

  function handleSourceChange(_event, nextSource) {
    if (!nextSource) return;
    setSource(nextSource);
    setSelectedItemKey(null);
  }

  function handleSelectItem(item) {
    // the name follows the picked list until the user types its own
    const isNameFree = !name || name === selectedItem?.name;
    setSelectedItemKey(getItemKey(source, item));
    if (isNameFree) setName(item.name ?? "");
  }

  function handleRemoveFavorite(event, item) {
    event.stopPropagation();
    removeFavorite(item.sourceListingId);
    if (selectedItemKey === item.sourceListingId) setSelectedItemKey(null);
  }

  async function handleCreate() {
    if (!canCreate) return;
    setBusy(true);
    try {
      let listing;
      if (source === SOURCE_EMPTY) {
        listing = await createBusinessObjectListing({
          name,
          typeKey: createdTypeKey,
          canLocateBusinessObjects,
        });
      } else {
        const result = await createFromLibrary({
          library: { ...selectedItem, typeKey: createdTypeKey },
          name,
          canLocateBusinessObjects,
        });
        listing = result?.listing;
        if (result) dispatch(setToaster({ message: createdS(result) }));
      }
      if (listing) {
        dispatch(setSelectedListingId(listing.id));
        onCreated?.(listing);
      }
    } catch (error) {
      console.error("[businessObjects] create listing", error);
      dispatch(
        setToaster({ message: error?.message ?? `${error}`, isError: true })
      );
    } finally {
      setBusy(false);
    }
    onClose();
  }

  // render

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{titleS}</DialogTitle>
      <DialogContent>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={source}
          onChange={handleSourceChange}
          sx={{ mb: 2 }}
        >
          <ToggleButton value={SOURCE_EMPTY}>{sourceEmptyS}</ToggleButton>
          <ToggleButton value={SOURCE_LIBRARY}>{sourceLibraryS}</ToggleButton>
          <ToggleButton value={SOURCE_FAVORITES}>
            {sourceFavoritesS}
          </ToggleButton>
        </ToggleButtonGroup>
        {source !== SOURCE_EMPTY && sourceItems.length === 0 && (
          <Typography
            variant="body2"
            sx={{ color: "text.secondary", mb: 2, textAlign: "center" }}
          >
            {source === SOURCE_LIBRARY ? noLibraryS : noFavoriteS}
          </Typography>
        )}
        {source !== SOURCE_EMPTY && sourceItems.length > 0 && (
          <List
            dense
            disablePadding
            sx={{
              mb: 2,
              maxHeight: 240,
              overflowY: "auto",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1,
            }}
          >
            {sourceItems.map((item) => {
              const itemKey = getItemKey(source, item);
              const count = item.items?.length ?? 0;
              return (
                <ListItemButton
                  key={itemKey}
                  selected={itemKey === selectedItemKey}
                  onClick={() => handleSelectItem(item)}
                >
                  <ListItemText
                    primary={item.name}
                    secondary={
                      item.description
                        ? `${rowsCountS(count)} — ${item.description}`
                        : rowsCountS(count)
                    }
                  />
                  {source === SOURCE_FAVORITES && (
                    <Tooltip title={removeFavoriteS} arrow>
                      <Box component="span" sx={{ flexShrink: 0 }}>
                        <IconButton
                          size="small"
                          onClick={(e) => handleRemoveFavorite(e, item)}
                        >
                          <DeleteOutline fontSize="small" />
                        </IconButton>
                      </Box>
                    </Tooltip>
                  )}
                </ListItemButton>
              );
            })}
          </List>
        )}
        <TextField
          autoFocus
          fullWidth
          size="small"
          label={nameS}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleCreate();
          }}
          sx={{ mt: 1 }}
        />
        {hasLocate && (
          <>
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={canLocateBusinessObjects}
                  onChange={(e) => setCanLocate(e.target.checked)}
                />
              }
              label={<Typography variant="body2">{canLocateS}</Typography>}
              sx={{ mt: 1, ml: 0 }}
            />
            <Typography
              variant="caption"
              sx={{ display: "block", color: "text.secondary" }}
            >
              {canLocateCaptionS}
            </Typography>
          </>
        )}
        {showTypeSelector && (
          <TextField
            select
            fullWidth
            size="small"
            label={typeS}
            value={selectedTypeKey}
            onChange={(e) => setSelectedTypeKey(e.target.value)}
            sx={{ mt: 2 }}
          >
            {BUSINESS_OBJECT_TYPES.map((type) => (
              <MenuItem key={type.key} value={type.key}>
                {type.defaultLabel}
              </MenuItem>
            ))}
          </TextField>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button
          variant="contained"
          onClick={handleCreate}
          disabled={!canCreate}
        >
          {createS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
