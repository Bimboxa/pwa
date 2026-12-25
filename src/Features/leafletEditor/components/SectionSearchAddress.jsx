import React, { useState, useEffect, useMemo } from "react";

import {
  Autocomplete,
  Box,
  TextField,
  CircularProgress,
  Grid,
  Typography,
} from "@mui/material";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import MyLocationIcon from "@mui/icons-material/MyLocation";
import HistoryIcon from "@mui/icons-material/History";
import { debounce } from "@mui/material/utils";

import {
  loadRecentAddressSearchesFromLocalStorage,
  storeRecentAddressSearchInLocalStorage,
} from "../services/recentAddressSearchesLocalStorage";

// Géoplateforme geocoding API (BAN-compatible). The historical
// api-adresse.data.gouv.fr endpoint was decommissioned in January 2026 and
// only survives as a redirect to this URL.
const SEARCH_URL = "https://data.geopf.fr/geocodage/search/";

const TYPE_MY_LOCATION = "MY_LOCATION";
const TYPE_RECENT = "RECENT";

// `fullWidth`: fill the parent (which then sets the width) instead of the
// default fixed 350 px.
export default function SectionSearchAddress({
  onLatLongChange,
  fullWidth = false,
}) {
  // strings

  const placeholderS = "Rechercher une adresse";
  const myLocationS = "Ma localisation";
  const recentSearchesS = "Recherches récentes";
  const noOptionsS = "Aucune adresse trouvée";
  const loadingS = "Chargement...";
  const locationDeniedS = "Autorisation de localisation refusée";
  const locationUnavailableS = "Localisation indisponible";

  // state

  const [inputValue, setInputValue] = useState("");
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(null);
  const [value, setValue] = useState(null);
  const [recentAddresses, setRecentAddresses] = useState(
    loadRecentAddressSearchesFromLocalStorage
  );

  // helpers

  // Options shown while the field is empty: "my location", then the last
  // searches (they carry their coordinates, no geocoding request needed).
  const emptyInputOptions = useMemo(
    () => [
      { type: TYPE_MY_LOCATION, label: myLocationS },
      ...recentAddresses.map((address) => ({ ...address, type: TYPE_RECENT })),
    ],
    [recentAddresses]
  );

  // Debounced fetch so the API is not hit on every keystroke
  const fetchAddress = useMemo(
    () =>
      debounce((request, callback) => {
        const params = new URLSearchParams({ q: request.input, limit: "5" });
        fetch(`${SEARCH_URL}?${params}`)
          .then((response) => response.json())
          .then((data) => {
            const formattedOptions = data.features?.map((feature) => ({
              label: feature.properties.label,
              city: feature.properties.city,
              postcode: feature.properties.postcode,
              // GeoJSON order: [longitude, latitude]
              coordinates: feature.geometry.coordinates,
            }));
            callback(formattedOptions);
          })
          .catch((err) => {
            console.error("Erreur API Adresse:", err);
            callback([]);
          });
      }, 400),
    []
  );

  useEffect(() => {
    let active = true;

    if (inputValue === "") {
      setOptions(emptyInputOptions);
      setLoading(false);
      return undefined;
    }

    setLoading(true);

    fetchAddress({ input: inputValue }, (results) => {
      if (active) {
        let newOptions = [];
        if (value) {
          newOptions = [value];
        }
        if (results) {
          newOptions = [...newOptions, ...results];
        }
        setOptions(newOptions);
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [value, inputValue, fetchAddress, emptyInputOptions]);

  // handlers

  function handleMyLocation() {
    if (!navigator.geolocation) {
      setLocationError(locationUnavailableS);
      return;
    }
    setLocationError(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { latitude, longitude } = position.coords;
        if (onLatLongChange) onLatLongChange(latitude, longitude);
      },
      (error) => {
        setLocating(false);
        setLocationError(
          error.code === error.PERMISSION_DENIED
            ? locationDeniedS
            : locationUnavailableS
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleInputChange(event, newInputValue, reason) {
    event?.stopPropagation();
    // "My location" is an action, not a selection: keep the field empty.
    if (reason !== "input" && newInputValue === myLocationS) return;
    setLocationError(null);
    setInputValue(newInputValue);
  }

  function handleChange(event, newValue) {
    if (newValue?.type === TYPE_MY_LOCATION) {
      handleMyLocation();
      return;
    }

    // drop the menu-only "type" marker from the selected value
    let address = null;
    if (newValue) {
      const { label, city, postcode, coordinates } = newValue;
      address = { label, city, postcode, coordinates };
    }

    setValue(address);

    if (address?.coordinates) {
      const [longitude, latitude] = address.coordinates;
      setRecentAddresses(storeRecentAddressSearchInLocalStorage(address));
      if (onLatLongChange) onLatLongChange(latitude, longitude);
    } else if (onLatLongChange) {
      // selection cleared
      onLatLongChange(null, null);
    }
  }

  // render

  return (
    <Autocomplete
      id="address-search-france"
      size="small"
      sx={{ width: fullWidth ? 1 : 350 }}
      getOptionLabel={(option) =>
        typeof option === "string" ? option : option.label
      }
      isOptionEqualToValue={(option, v) => option.label === v.label}
      filterOptions={(x) => x} // no local filtering, the API already filters
      options={options}
      groupBy={(option) => (option.type === TYPE_RECENT ? recentSearchesS : "")}
      renderGroup={(params) => (
        <li key={params.key}>
          {params.group && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", px: 2, pt: 1, pb: 0.5 }}
            >
              {params.group}
            </Typography>
          )}
          <Box component="ul" sx={{ p: 0 }}>
            {params.children}
          </Box>
        </li>
      )}
      openOnFocus
      autoComplete
      includeInputInList
      filterSelectedOptions
      value={value}
      inputValue={inputValue}
      noOptionsText={noOptionsS}
      loading={loading}
      loadingText={loadingS}
      onInputChange={handleInputChange}
      onChange={handleChange}
      renderOption={(props, option) => {
        const { key, ...optionProps } = props;
        const isMyLocation = option.type === TYPE_MY_LOCATION;
        let Icon = LocationOnIcon;
        if (isMyLocation) Icon = MyLocationIcon;
        else if (option.type === TYPE_RECENT) Icon = HistoryIcon;
        return (
          <li key={key} {...optionProps}>
            <Grid container alignItems="center" sx={{ width: 1 }}>
              <Grid item sx={{ display: "flex", width: 44 }}>
                <Icon
                  sx={{
                    color: isMyLocation ? "primary.main" : "text.secondary",
                  }}
                />
              </Grid>
              <Grid
                item
                sx={{ width: "calc(100% - 44px)", wordWrap: "break-word" }}
              >
                <Typography variant="body1" color="text.primary">
                  {option.label}
                </Typography>
                {!isMyLocation && (
                  <Typography variant="body2" color="text.secondary">
                    {option.postcode} {option.city}
                  </Typography>
                )}
              </Grid>
            </Grid>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder={placeholderS}
          fullWidth
          error={Boolean(locationError)}
          helperText={locationError}
          onKeyDown={(event) => {
            event.stopPropagation();
          }}
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <React.Fragment>
                {loading || locating ? (
                  <CircularProgress color="inherit" size={20} />
                ) : null}
                {params.InputProps.endAdornment}
              </React.Fragment>
            ),
          }}
        />
      )}
    />
  );
}
