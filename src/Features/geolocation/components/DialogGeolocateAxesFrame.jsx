import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";

import {
  Alert,
  Box,
  Button,
  DialogActions,
  DialogContent,
  FormControl,
  InputLabel,
  ListSubheader,
  MenuItem,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";

import useProjectGeolocation from "../hooks/useProjectGeolocation";
import setProjectGeolocationService from "../services/setProjectGeolocationService";
import {
  getFrameGeolocation,
  getWorldGeolocationFromFrame,
} from "../utils/frameGeolocation";
import getWorldGeolocationFromBaseMap from "../utils/getWorldGeolocationFromBaseMap";
import { parseDecimal, parseLatLngPair } from "../utils/parseLatLngInput";

const MODE_FIELDS = "FIELDS";
const MODE_BASE_MAP = "BASE_MAP";

function formatCoord(v) {
  return Number(v.toFixed(7)).toString();
}
function formatAzimuth(v) {
  return Number(v.toFixed(2)).toString();
}

// Dialog of « Géolocaliser le repère »: GPS position of the origin of the
// user frame + compass bearing of its X axis, typed in or deduced from a
// geolocated base map laid flat. What is stored is the geolocation of the
// WORLD frame of the project (project.geolocation), so that the values of
// the user frame follow it when it is moved.
export default function DialogGeolocateAxesFrame({ open, onClose }) {
  // strings

  const titleS = "Géolocaliser le repère";
  const introS =
    "Position GPS du centre du repère et orientation de son axe X. La géolocalisation est enregistrée sur le projet : elle suit le repère quand il est déplacé ou réorienté.";
  const geolocatedS = "Projet géolocalisé.";
  const notGeolocatedS = "Projet non géolocalisé.";
  const fieldsModeS = "Coordonnées";
  const baseMapModeS = "Depuis un fond de plan";
  const latS = "Latitude";
  const lngS = "Longitude";
  const azimuthS = "Azimut de l'axe X (°)";
  const azimuthHelperS = "0° = nord, 90° = est (sens horaire).";
  const latHelperS = "Degrés décimaux. Coller « lat, lng » remplit les deux.";
  const baseMapLabelS = "Fond de plan géolocalisé";
  const noBaseMapS =
    "Aucun fond de plan géolocalisé à plat dans ce projet (image satellite, par exemple).";
  const previewS = "Repère";
  const noNameS = "Sans nom";
  const saveS = "Enregistrer";
  const removeS = "Supprimer la géolocalisation";
  const closeS = "Fermer";

  // data

  const { value: geolocation, loading, projectId } = useProjectGeolocation();
  const axesSettings = useSelector((s) => s.threedEditor.axesSettings);
  const listings = useProjectBaseMapListings({});
  const { value: baseMaps } = useBaseMaps({ includeDisabledListings: true });

  // state

  const [mode, setMode] = useState(MODE_FIELDS);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [azimuth, setAzimuth] = useState("");
  const [baseMapId, setBaseMapId] = useState("");
  const initialisedRef = useRef(false);

  // helpers

  const frame = useMemo(
    () => ({ origin: axesSettings?.origin, yawDeg: axesSettings?.yawDeg }),
    [axesSettings?.origin, axesSettings?.yawDeg]
  );

  // geolocated base maps laid flat → their world geolocation
  const worldGeolocationByBaseMapId = useMemo(() => {
    const map = new Map();
    for (const baseMap of baseMaps ?? []) {
      const world = getWorldGeolocationFromBaseMap(baseMap);
      if (world) map.set(baseMap.id, world);
    }
    return map;
  }, [baseMaps]);

  const baseMapWorldGeolocation =
    worldGeolocationByBaseMapId.get(baseMapId) ?? null;
  const baseMapFrameGeolocation = baseMapWorldGeolocation
    ? getFrameGeolocation(baseMapWorldGeolocation, frame)
    : null;

  const latValue = parseDecimal(lat);
  const lngValue = parseDecimal(lng);
  const azimuthValue = parseDecimal(azimuth);
  const latError = lat !== "" && !(Math.abs(latValue) <= 90);
  const lngError = lng !== "" && !(Math.abs(lngValue) <= 180);
  const azimuthError = azimuth !== "" && !Number.isFinite(azimuthValue);
  const fieldsValid =
    Math.abs(latValue) <= 90 &&
    Math.abs(lngValue) <= 180 &&
    Number.isFinite(azimuthValue);

  const canSave =
    Boolean(projectId) &&
    (mode === MODE_FIELDS ? fieldsValid : Boolean(baseMapWorldGeolocation));

  // effect — fields initialised once from the current geolocation of the
  // user frame

  useEffect(() => {
    if (loading || initialisedRef.current) return;
    initialisedRef.current = true;
    if (!geolocation) return;
    const current = getFrameGeolocation(geolocation, frame);
    setLat(formatCoord(current.lat));
    setLng(formatCoord(current.lng));
    setAzimuth(formatAzimuth(current.azimuthXDeg));
  }, [loading, geolocation, frame]);

  // handlers

  function handleModeChange(_event, value) {
    if (value) setMode(value);
  }

  function handleLatChange(event) {
    const pair = parseLatLngPair(event.target.value);
    if (pair) {
      setLat(String(pair.lat));
      setLng(String(pair.lng));
      return;
    }
    setLat(event.target.value);
  }

  async function handleSave() {
    if (!canSave) return;
    const world =
      mode === MODE_FIELDS
        ? getWorldGeolocationFromFrame(
            { lat: latValue, lng: lngValue, azimuthXDeg: azimuthValue },
            frame
          )
        : baseMapWorldGeolocation;
    await setProjectGeolocationService(projectId, world);
    onClose();
  }

  async function handleRemove() {
    await setProjectGeolocationService(projectId, null);
    onClose();
  }

  // render helpers

  function renderBaseMapItems() {
    const items = [];
    for (const listing of listings ?? []) {
      const listingBaseMaps = (baseMaps ?? []).filter(
        (bm) =>
          bm.listingId === listing.id && worldGeolocationByBaseMapId.has(bm.id)
      );
      if (listingBaseMaps.length === 0) continue;
      items.push(
        <ListSubheader key={`header-${listing.id}`} sx={{ lineHeight: "32px" }}>
          {listing.name || noNameS}
        </ListSubheader>
      );
      for (const bm of listingBaseMaps) {
        items.push(
          <MenuItem key={bm.id} value={bm.id}>
            <Typography variant="body2">{bm.name || noNameS}</Typography>
          </MenuItem>
        );
      }
    }
    return items;
  }

  // render

  const baseMapItems = mode === MODE_BASE_MAP ? renderBaseMapItems() : [];

  return (
    <DialogGeneric
      title={titleS}
      open={open}
      onClose={onClose}
      width={440}
      // the toolbar hotkeys stay quiet while typing here
      onKeyDown={(e) => e.stopPropagation()}
    >
      <DialogContent
        sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 0 }}
      >
        <Typography variant="body2" color="text.secondary">
          {introS}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {geolocation ? geolocatedS : notGeolocatedS}
        </Typography>

        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={mode}
          onChange={handleModeChange}
        >
          <ToggleButton value={MODE_FIELDS} sx={{ textTransform: "none" }}>
            {fieldsModeS}
          </ToggleButton>
          <ToggleButton value={MODE_BASE_MAP} sx={{ textTransform: "none" }}>
            {baseMapModeS}
          </ToggleButton>
        </ToggleButtonGroup>

        {mode === MODE_FIELDS && (
          <>
            <Box sx={{ display: "flex", gap: 1 }}>
              <TextField
                size="small"
                fullWidth
                label={latS}
                value={lat}
                error={latError}
                onChange={handleLatChange}
              />
              <TextField
                size="small"
                fullWidth
                label={lngS}
                value={lng}
                error={lngError}
                onChange={(e) => setLng(e.target.value)}
              />
            </Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ mt: -1.5 }}
            >
              {latHelperS}
            </Typography>
            <TextField
              size="small"
              label={azimuthS}
              value={azimuth}
              error={azimuthError}
              helperText={azimuthHelperS}
              onChange={(e) => setAzimuth(e.target.value)}
            />
          </>
        )}

        {mode === MODE_BASE_MAP &&
          (baseMapItems.length === 0 ? (
            <Alert severity="info">{noBaseMapS}</Alert>
          ) : (
            <>
              <FormControl fullWidth size="small">
                <InputLabel>{baseMapLabelS}</InputLabel>
                <Select
                  value={baseMapId}
                  label={baseMapLabelS}
                  onChange={(e) => setBaseMapId(e.target.value)}
                  MenuProps={{ PaperProps: { sx: { maxHeight: 300 } } }}
                >
                  {baseMapItems}
                </Select>
              </FormControl>
              {baseMapFrameGeolocation && (
                <Typography variant="caption" color="text.secondary">
                  {`${previewS} : ${formatCoord(baseMapFrameGeolocation.lat)}, ${formatCoord(baseMapFrameGeolocation.lng)} · X ${formatAzimuth(baseMapFrameGeolocation.azimuthXDeg)}°`}
                </Typography>
              )}
            </>
          ))}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button
          color="error"
          disabled={!geolocation}
          onClick={handleRemove}
          sx={{ textTransform: "none", mr: "auto" }}
        >
          {removeS}
        </Button>
        <Button onClick={onClose} sx={{ textTransform: "none" }}>
          {closeS}
        </Button>
        <Button
          variant="contained"
          disabled={!canSave}
          onClick={handleSave}
          sx={{ textTransform: "none" }}
        >
          {saveS}
        </Button>
      </DialogActions>
    </DialogGeneric>
  );
}
