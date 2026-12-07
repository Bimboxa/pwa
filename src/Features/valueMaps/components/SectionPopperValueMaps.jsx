import { useDispatch, useSelector } from "react-redux";

import { setHiddenListingsIds } from "Features/listings/listingsSlice";
import { setValueMapDisplay } from "../valueMapsSlice";

import {
  Box,
  IconButton,
  ListItemButton,
  Slider,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  RadioButtonChecked,
  RadioButtonUnchecked,
  Visibility,
  VisibilityOff,
} from "@mui/icons-material";

import AvatarListing from "Features/listings/components/AvatarListing";
import SectionListingPluginProcedures from "Features/plugins/components/SectionListingPluginProcedures";
import activeListingCardSx from "Features/popperMapListings/utils/activeListingCardSx";

import useValueMapListings from "../hooks/useValueMapListings";

import getValueMapDisplay, {
  formatValueMapValue,
  getShownRange,
} from "../utils/getValueMapDisplay";
import { getPaletteCssGradient } from "../utils/valueMapPalettes";

// Colour scale of the shown field: ramp + lowest / highest value.
function BoxValueMapLegend({ field, range }) {
  return (
    <Box sx={{ px: 1.5, pt: 0.5, pb: 1 }}>
      <Box
        sx={{
          height: 10,
          borderRadius: 0.5,
          border: "1px solid",
          borderColor: "panel.border",
          background: getPaletteCssGradient(field.palette),
        }}
      />
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          mt: 0.25,
          color: "panel.textMuted",
        }}
      >
        <Typography variant="caption">
          {formatValueMapValue(range.domain[0], field)}
        </Typography>
        <Typography variant="caption">
          {formatValueMapValue(range.domain[1], field)}
        </Typography>
      </Box>
      <Typography variant="caption" sx={{ color: "panel.textMuted" }}>
        {`min ${formatValueMapValue(range.min, field)} · max ${formatValueMapValue(range.max, field)}`}
      </Typography>
    </Box>
  );
}

// One value-map listing: variants, one row per field (a single field is
// shown at a time), legend, opacity, and the procedures computing its maps.
// `accent` set: the body of the ACTIVE listing of the listing selector — the
// same accent card as an annotation listing's templates, without header (the
// selector names the listing and carries its eye). Otherwise a legend card
// with its own header (avatar, name, eye).
function CardValueMapListing({ listing, maps, baseMapId, accent = null }) {
  const dispatch = useDispatch();

  // strings

  const showS = "Afficher la carte";
  const hideS = "Masquer la carte";
  const opacityS = "Opacité";
  const noMapS = "Aucune carte calculée";
  const noMapHereS = "Aucune carte sur ce fond de plan";
  const computedS = "Calculée le";

  // data

  const stored = useSelector(
    (s) => s.valueMaps.displayByListingId[listing.id]
  );
  const hiddenListingsIds = useSelector(
    (s) => s.listings.hiddenListingsIds || []
  );

  // helpers

  const display = getValueMapDisplay(listing, stored, hiddenListingsIds);
  const fields = listing.valueMap?.fields ?? [];
  const variants = listing.valueMap?.variants ?? [];
  const range = getShownRange(maps, display);
  const mapHere = maps.find((map) => map.baseMapId === baseMapId);
  const computedAt = (mapHere ?? maps[0])?.updatedAt;

  // handlers

  const update = (changes) =>
    dispatch(setValueMapDisplay({ listingId: listing.id, changes }));

  // the listing's eye, shared with the annotation listings
  const setHidden = (hidden) =>
    dispatch(
      setHiddenListingsIds(
        hidden
          ? [...hiddenListingsIds, listing.id]
          : hiddenListingsIds.filter((id) => id !== listing.id)
      )
    );

  // render

  return (
    <Box
      sx={{
        mx: 1,
        my: 1,
        overflow: "hidden",
        ...(accent
          ? activeListingCardSx(accent)
          : {
              borderRadius: 1.5,
              bgcolor: "common.white",
              border: "1px solid",
              borderColor: "panel.border",
            }),
      }}
    >
      {!accent && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            pl: 1,
            pr: 0.5,
            py: 0.5,
            bgcolor: "panel.sectionBg",
            opacity: display.hidden ? 0.6 : 1,
          }}
        >
          <AvatarListing
            listing={listing}
            size={22}
            variant={display.hidden ? "muted" : "visible"}
          />
          <Typography
            variant="body2"
            noWrap
            sx={{ flex: 1, minWidth: 0, fontWeight: 600 }}
          >
            {listing.name || "Carte de valeurs"}
          </Typography>
          <Tooltip title={display.hidden ? showS : hideS}>
            <IconButton size="small" onClick={() => setHidden(!display.hidden)}>
              {display.hidden ? (
                <VisibilityOff sx={{ fontSize: 16 }} />
              ) : (
                <Visibility sx={{ fontSize: 16 }} />
              )}
            </IconButton>
          </Tooltip>
        </Box>
      )}

      {variants.length > 1 && (
        <Box sx={{ px: 1.5, pt: 1 }}>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={display.variantKey}
            onChange={(_, variantKey) => variantKey && update({ variantKey })}
          >
            {variants.map((variant) => (
              <ToggleButton
                key={variant.key}
                value={variant.key}
                sx={{ py: 0.25, textTransform: "none" }}
              >
                {variant.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      )}

      <Box sx={{ py: 0.5 }}>
        {fields.map((field) => {
          const selected = field.key === display.field?.key;
          return (
            <ListItemButton
              key={field.key}
              selected={selected}
              onClick={() => {
                update({ fieldKey: field.key });
                // picking a field shows the map
                if (display.hidden) setHidden(false);
              }}
              sx={{ pl: 1.5, pr: 1, py: 0.25, gap: 1 }}
            >
              {selected ? (
                <RadioButtonChecked sx={{ fontSize: 16 }} color="secondary" />
              ) : (
                <RadioButtonUnchecked
                  sx={{ fontSize: 16, color: "panel.iconMuted" }}
                />
              )}
              <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                {field.label}
              </Typography>
              {field.unit && (
                <Typography variant="caption" sx={{ color: "panel.textMuted" }}>
                  {field.unit}
                </Typography>
              )}
            </ListItemButton>
          );
        })}
      </Box>

      {display.field && range && (
        <BoxValueMapLegend field={display.field} range={range} />
      )}

      {maps.length > 0 && (
        <Box
          sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 1.5 }}
        >
          <Typography variant="caption" sx={{ color: "panel.textMuted" }}>
            {opacityS}
          </Typography>
          <Slider
            size="small"
            min={0.1}
            max={1}
            step={0.05}
            value={display.opacity}
            onChange={(_, opacity) => update({ opacity })}
          />
        </Box>
      )}

      <Typography
        variant="caption"
        sx={{
          display: "block",
          px: 1.5,
          pb: 1,
          color: "panel.textMuted",
          fontStyle: mapHere ? "normal" : "italic",
        }}
      >
        {!maps.length
          ? noMapS
          : !mapHere
            ? noMapHereS
            : `${computedS} ${new Date(computedAt).toLocaleString("fr-FR", {
                dateStyle: "short",
                timeStyle: "short",
              })}`}
      </Typography>

      {/* procedures a plugin runs to compute the maps — self-hiding */}
      <SectionListingPluginProcedures
        listingId={listing.id}
        sx={{ mx: 1, mb: 1 }}
      />
    </Box>
  );
}

// Listings popper: the value-map listings of the scope ("cartes de
// valeurs" — coloured meshes, see LayerValueMaps2d). They are not drawing
// lists: a card picks the field its listing shows on the plan.
// - `listingId` (+ `accent`): the card of that listing only — the body of
//   the active listing, where an annotation listing shows its templates;
// - without: one card per listing (legend poppers, which show every listing
//   at once).
// Renders nothing when the scope has no such listing.
export default function SectionPopperValueMaps({
  baseMapId,
  listingId = null,
  accent = null,
}) {
  // data

  const allItems = useValueMapListings();

  // helpers

  const items = listingId
    ? allItems.filter((item) => item.listing.id === listingId)
    : allItems;

  // render

  if (!items.length) return null;

  return (
    <Box>
      {items.map(({ listing, maps }) => (
        <CardValueMapListing
          key={listing.id}
          listing={listing}
          maps={maps}
          baseMapId={baseMapId}
          accent={listingId ? (accent ?? "secondary.main") : null}
        />
      ))}
    </Box>
  );
}
