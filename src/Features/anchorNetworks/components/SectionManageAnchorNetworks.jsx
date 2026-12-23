import { useMemo } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  setAnchorNetworksAnnotationsDisplay,
  setAnchorNetworksVisible,
} from "../anchorNetworksSlice";
import { setSelectedNode } from "Features/mapEditor/mapEditorSlice";
import {
  setSelectedItem,
  setShowAnnotationsProperties,
} from "Features/selection/selectionSlice";

import {
  Box,
  FormControlLabel,
  IconButton,
  ListItemText,
  MenuItem,
  MenuList,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useAnchorNetworksOnBaseMap from "../hooks/useAnchorNetworksOnBaseMap";
import deleteAnchorNetworkService from "../services/deleteAnchorNetworkService";
import {
  ANNOTATIONS_DISPLAY_ALL,
  ANNOTATIONS_DISPLAY_CONNECTED,
} from "../constants/anchorNetworks";
import {
  buildAnchorNetworkSelectionItem,
  selectSelectedAnchorNetworkId,
} from "../utils/anchorNetworkSelection";
import getAnchorNetworkConnections from "../utils/getAnchorNetworkConnections";

// Body of the « Annotations du réseau » panel (MANAGE_ANCHOR_NETWORKS):
// - the display option: every annotation, or only the ones connected to a
//   network of the displayed base map;
// - the networks of the base map (click = select, bin = delete), each with
//   its number of locked points;
// - the annotations connected to them (a vertex on a network point),
//   click = select.
// Mounted only while the panel is open (its queries run then).
export default function SectionManageAnchorNetworks({
  baseMap,
  readOnly,
  onClose,
}) {
  const dispatch = useDispatch();

  // strings

  const optionS = "N'afficher que les annotations connectées";
  const networksS = "Réseaux du fond de plan";
  const noNetworkS = "Aucun réseau sur ce fond de plan";
  const annotationsS = "Annotations connectées";
  const noAnnotationS =
    "Aucune annotation n'a de sommet sur un point d'un réseau";
  const deleteS = "Supprimer le réseau";

  // data

  const visible = useSelector((s) => s.anchorNetworks.visible);
  const display = useSelector((s) => s.anchorNetworks.annotationsDisplay);
  const selectedId = useSelector(selectSelectedAnchorNetworkId);
  const networks = useAnchorNetworksOnBaseMap(baseMap, {
    ignoreVisibility: true,
  });
  const annotations = useAnnotationsV2({
    caller: "SectionManageAnchorNetworks",
    filterByMainBaseMap: true,
    filterBySelectedScope: true,
  });

  // helpers

  const connectedOnly = visible && display === ANNOTATIONS_DISPLAY_CONNECTED;

  const rows = useMemo(() => {
    const byId = new Map();
    networks.forEach((network) => {
      getAnchorNetworkConnections({
        points: network.points,
        annotations,
      }).forEach((c) => {
        const row = byId.get(c.annotationId) ?? { count: 0, names: new Set() };
        row.count += 1;
        row.names.add(network.name);
        byId.set(c.annotationId, row);
      });
    });
    return (annotations ?? [])
      .filter((a) => byId.has(a.id))
      .map((a) => ({ annotation: a, ...byId.get(a.id) }));
  }, [networks, annotations]);

  // handlers

  function handleToggleOption(event) {
    // The filter reads the networks: they must be shown.
    if (event.target.checked && !visible) {
      dispatch(setAnchorNetworksVisible(true));
    }
    dispatch(
      setAnchorNetworksAnnotationsDisplay(
        event.target.checked
          ? ANNOTATIONS_DISPLAY_CONNECTED
          : ANNOTATIONS_DISPLAY_ALL
      )
    );
  }

  function handleSelectNetwork(network) {
    // A selected network must be seen.
    if (!visible) dispatch(setAnchorNetworksVisible(true));
    dispatch(setSelectedItem(buildAnchorNetworkSelectionItem(network.id)));
    onClose?.();
  }

  function handleDeleteNetwork(event, network) {
    event.stopPropagation();
    if (network.id === selectedId) dispatch(setSelectedItem(null));
    deleteAnchorNetworkService(network.id);
  }

  function handleSelectAnnotation(annotation) {
    dispatch(
      setSelectedNode({
        nodeId: annotation.id,
        nodeType: "ANNOTATION",
        nodeListingId: annotation.listingId,
        annotationType: annotation.type,
        origin: "LISTING",
      })
    );
    dispatch(
      setSelectedItem({
        id: annotation.id,
        type: "NODE",
        nodeType: "ANNOTATION",
        nodeId: annotation.id,
        annotationType: annotation.type,
        listingId: annotation.listingId,
        annotationTemplateId: annotation.annotationTemplateId,
      })
    );
    dispatch(setShowAnnotationsProperties(true));
    onClose?.();
  }

  // render

  const caption = (text) => (
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ display: "block", px: 2, pt: 1.5, pb: 0.5 }}
    >
      {text}
    </Typography>
  );
  const empty = (text) => (
    <Typography variant="body2" color="text.disabled" sx={{ px: 2, pb: 1 }}>
      {text}
    </Typography>
  );

  return (
    <Box sx={{ pb: 1 }}>
      <Box sx={{ px: 2, pt: 1 }}>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={connectedOnly}
              onChange={handleToggleOption}
            />
          }
          label={<Typography variant="body2">{optionS}</Typography>}
        />
      </Box>

      {caption(networksS)}
      {networks.length === 0 ? (
        empty(noNetworkS)
      ) : (
        <MenuList dense disablePadding>
          {networks.map((network) => {
            const locked = network.points.filter((p) => p.locked).length;
            return (
              <MenuItem
                key={network.id}
                selected={network.id === selectedId}
                onClick={() => handleSelectNetwork(network)}
                sx={{ opacity: visible ? 1 : 0.6, pr: 1 }}
              >
                <ListItemText
                  primary={network.name}
                  secondary={`${network.points.length} points · ${locked} verrouillé${locked > 1 ? "s" : ""}`}
                  slotProps={{
                    primary: { variant: "body2", sx: { fontWeight: 600 } },
                    secondary: { variant: "caption" },
                  }}
                />
                {!readOnly && (
                  <Tooltip title={deleteS}>
                    <IconButton
                      size="small"
                      onClick={(e) => handleDeleteNetwork(e, network)}
                      sx={{ color: "text.disabled" }}
                    >
                      <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                )}
              </MenuItem>
            );
          })}
        </MenuList>
      )}

      {caption(`${annotationsS} (${rows.length})`)}
      {rows.length === 0 ? (
        empty(noAnnotationS)
      ) : (
        <MenuList
          dense
          disablePadding
          sx={{ maxHeight: 260, overflowY: "auto" }}
        >
          {rows.map(({ annotation, count, names }) => (
            <MenuItem
              key={annotation.id}
              onClick={() => handleSelectAnnotation(annotation)}
            >
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: "2px",
                  flexShrink: 0,
                  mr: 1.25,
                  bgcolor:
                    annotation.fillColor ??
                    annotation.strokeColor ??
                    "text.disabled",
                }}
              />
              <ListItemText
                primary={annotation.label || annotation.type}
                secondary={`${count} point${count > 1 ? "s" : ""} · ${[...names].join(", ")}`}
                slotProps={{
                  primary: { variant: "body2", noWrap: true },
                  secondary: { variant: "caption", noWrap: true },
                }}
              />
            </MenuItem>
          ))}
        </MenuList>
      )}
    </Box>
  );
}
