import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import db from "App/db/db";

import usePluginManifests from "../hooks/usePluginManifests";

import { Box } from "@mui/material";

import RowProcedureRun from "Features/annotationsAuto/components/RowProcedureRun";
import { getValueMapsOfListings } from "Features/valueMaps/services/valueMapsDb";
import { isValueMapListing } from "Features/valueMaps/utils/sanitizeValueMapDefinition";

import { runPluginProcedure } from "../services/pluginProcedureBus";
import setPluginOutputsService, {
  getPluginOutputs,
} from "../services/setPluginOutputsService";
import setPluginValueMapsService from "../services/setPluginValueMapsService";
import getPluginListingKey from "../utils/getPluginListingKey";

const EMPTY = [];
const BUSY_MS = 1500;

// "Dessin auto" band of a listing owned by a plugin: the procedures the
// plugin's manifest declares for that listing (`contributes.procedures`).
// Same line as the built-in procedures (RowProcedureRun), but the work is
// done by the plugin: play sends it a "procedure.run" event, it answers by
// drawing its outputs ("annotations.setOutputs"). Once a procedure has
// outputs the line reads "update", and a delete button sweeps them.
// For a value-map listing the outputs are its maps ("valueMaps.set").
//
// Renders nothing for any other listing.
export default function SectionListingPluginProcedures({ listingId, sx }) {
  const dispatch = useDispatch();

  // strings

  const launchS = "Lancer le calcul";
  const updateS = "Mettre à jour";
  const deleteS = "Supprimer les annotations dessinées";
  const deleteMapsS = "Supprimer les cartes calculées";
  const notRunningS =
    "Le plugin n'est pas démarré : rechargez la page, puis relancez.";

  // data

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const manifests = usePluginManifests();

  const listing = useLiveQuery(
    () => (listingId ? db.listings.get(listingId) : null),
    [listingId]
  );
  const pluginKey = listing?.pluginKey ?? null;

  const outputs = useLiveQuery(
    () =>
      pluginKey ? getPluginOutputs({ projectId, scopeId, pluginKey }) : EMPTY,
    [projectId, scopeId, pluginKey]
  );

  // value-map listing: its maps are what the procedures produce
  const isValueMap = isValueMapListing(listing);
  const valueMaps = useLiveQuery(
    () => (isValueMap ? getValueMapsOfListings([listingId]) : EMPTY),
    [isValueMap, listingId]
  );

  // state

  const [busyKey, setBusyKey] = useState(null);

  // helpers

  const procedures = pluginKey
    ? (manifests[pluginKey]?.procedures ?? EMPTY).filter(
        (p) => p.listing === getPluginListingKey(listing)
      )
    : EMPTY;

  const hasOutputs = (procedure) =>
    isValueMap
      ? (valueMaps ?? EMPTY).length > 0
      : Boolean(procedure.group) &&
        (outputs ?? EMPTY).some(
          (a) => a.pluginOutput?.group === procedure.group
        );

  // handlers

  function handlePlay(procedure) {
    const delivered = runPluginProcedure(pluginKey, { key: procedure.key });
    if (!delivered) {
      dispatch(setToaster({ message: notRunningS, isError: true }));
      return;
    }
    setBusyKey(procedure.key);
    setTimeout(() => setBusyKey(null), BUSY_MS);
  }

  async function handleDelete(procedure) {
    if (isValueMap) {
      await setPluginValueMapsService({
        projectId,
        scopeId,
        pluginKey,
        params: { listing: getPluginListingKey(listing), maps: [] },
      });
      return;
    }
    const { removed } = await setPluginOutputsService({
      projectId,
      scopeId,
      pluginKey,
      params: { group: procedure.group, annotations: [] },
    });
    if (removed) dispatch(triggerAnnotationsUpdate());
  }

  // render

  if (!procedures.length) return null;

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.5,
        ...sx,
      }}
    >
      {procedures.map((procedure) => (
        <RowProcedureRun
          key={procedure.key}
          label={procedure.label}
          hasOutputs={hasOutputs(procedure)}
          busy={busyKey === procedure.key}
          playTitle={hasOutputs(procedure) ? updateS : launchS}
          deleteTitle={isValueMap ? deleteMapsS : deleteS}
          onPlay={() => handlePlay(procedure)}
          onDelete={
            isValueMap || procedure.group ? () => handleDelete(procedure) : null
          }
        />
      ))}
    </Box>
  );
}
