import { useMemo, useState } from "react";

import { useDispatch } from "react-redux";

import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";

import { Box, Divider, Typography } from "@mui/material";

import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import HeaderTitleClose from "Features/layout/components/HeaderTitleClose";
import SectionPromptIaScopeRequest from "./SectionPromptIaScopeRequest";
import SectionPromptIaScopeResult from "./SectionPromptIaScopeResult";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import useListingsByScope from "Features/listings/hooks/useListingsByScope";
import useSelectedProject from "Features/projects/hooks/useSelectedProject";
import usePromptIaProjectInput from "Features/promptIaProject/hooks/usePromptIaProjectInput";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";
import useViewers from "Features/viewers/hooks/useViewers";
import useImportPromptIaScopeOutput from "../hooks/useImportPromptIaScopeOutput";

import buildPromptIaEmptyScopeZip from "../services/buildPromptIaEmptyScopeZip";
import buildPromptIaScopeExportZip from "../services/buildPromptIaScopeExportZip";

import { getVisibleListingTemplates } from "Features/chat/utils/buildAutoDetectionContext";
import {
  isPromptIaTemplate,
  summarizeTemplateForPrompt,
} from "Features/promptIa/services/buildPromptIaContext";
import {
  getAvailablePromptIaScopeKinds,
  getPromptIaScopeRequest,
} from "../utils/promptIaScopeListingKinds";

const sectionTitleSx = { fontWeight: 700, mb: 1 };

/*
 * The « Prompt IA » right-panel tool of the SCOPE module: sends the Krto to
 * an external AI chat (flat zip: its base maps of the active folders, the
 * attached documents, the instructions) and imports the answer — annotation
 * listings, quantities linked to the templates, issues — into the Krto. The
 * kinds of listings offered follow the modules shown in the left band of the
 * scope: a module that is not there is neither offered nor created.
 *
 * EMPTY Krto (no base map in its shown folders): the user drops the plans
 * with the documents, and the answer — necessarily a zip — brings the base
 * maps along.
 */
export default function PanelPromptIaScope() {
  const dispatch = useDispatch();

  // strings

  const titleS = "Prompt IA";
  const requestS = "Demande";
  const resultS = "Résultat";
  const noScopeS = "Ouvrez un Krto pour utiliser le Prompt IA.";

  // data

  const appConfig = useAppConfig();
  const { value: project } = useSelectedProject();
  const { value: scope } = useSelectedScope();
  // the modules shown in the left band of the scope
  const modules = useViewers();
  // hidden folders of the scope are already left out
  const { value: allBaseMaps } = useBaseMaps();
  const folders = useProjectBaseMapListings();
  const { value: listings } = useListingsByScope({
    filterByEntityModelType: "LOCATED_ENTITY",
  });
  const templates = useAnnotationTemplates();

  // helpers

  const scopeLabel = appConfig?.strings?.scope?.nameSingular ?? "Krto";

  const kinds = useMemo(
    () => getAvailablePromptIaScopeKinds(modules),
    [modules]
  );

  // base maps filed in a folder, folder by folder
  const { baseMaps, folderNameByListingId } = useMemo(() => {
    const names = {};
    (folders ?? []).forEach((folder) => {
      names[folder.id] = folder.name ?? null;
    });
    const order = (folders ?? []).map((folder) => folder.id);
    const filed = (allBaseMaps ?? []).filter(
      (baseMap) => baseMap.listingId && order.includes(baseMap.listingId)
    );
    return {
      baseMaps: order.flatMap((id) => filed.filter((b) => b.listingId === id)),
      folderNameByListingId: names,
    };
  }, [allBaseMaps, folders]);

  // listings the answer may continue, with the templates the model can use
  // (`subtractOnContact`: the template carves the annotations it touches)
  const existingListings = useMemo(
    () =>
      (listings ?? []).map((listing) => ({
        id: listing.id,
        name: listing.name,
        templates: getVisibleListingTemplates(templates, listing.id)
          .filter(isPromptIaTemplate)
          .map((template) => ({
            ...summarizeTemplateForPrompt(template),
            ...(template.subtractOnContact ? { subtractOnContact: true } : {}),
          })),
      })),
    [listings, templates]
  );

  // state

  const [uncheckedKindKeys, setUncheckedKindKeys] = useState([]);
  const [format, setFormat] = useState("zip");
  const [zooms, setZooms] = useState(false);

  const isEmpty = baseMaps.length === 0;
  const selectedKindKeys = kinds
    .map((kind) => kind.key)
    .filter((key) => !uncheckedKindKeys.includes(key));
  const requested = getPromptIaScopeRequest(kinds, selectedKindKeys);
  // what the import accepts: every kind whose module shows in the scope
  const accepted = getPromptIaScopeRequest(
    kinds,
    kinds.map((kind) => kind.key)
  );

  const input = usePromptIaProjectInput({
    project,
    requireDescription: false,
    buildZip: ({ project: p, description, entries }) =>
      isEmpty
        ? buildPromptIaEmptyScopeZip({
            project: p,
            scopeName: scope?.name ?? scopeLabel,
            description,
            entries,
            requested,
          })
        : buildPromptIaScopeExportZip({
            project: p,
            scopeName: scope?.name ?? scopeLabel,
            description,
            entries,
            baseMaps,
            folderNameByListingId,
            existingListings,
            requested,
            format,
            zooms,
          }),
  });

  const output = useImportPromptIaScopeOutput({
    baseMaps,
    existingListings,
    businessObjectListingTypes: accepted.businessObjectListingTypes,
    issuesEnabled: accepted.issues,
  });

  // handlers

  function handleClose() {
    dispatch(setSelectedMenuItemKey(null));
  }

  function handleToggleKind(key) {
    setUncheckedKindKeys((current) =>
      current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key]
    );
  }

  // render

  return (
    <BoxFlexVStretch>
      <HeaderTitleClose
        title={titleS}
        subtitle={scope?.name}
        onClose={handleClose}
      />

      {!scope?.id ? (
        <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>
          {noScopeS}
        </Typography>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <Box sx={{ p: 1.5 }}>
            <Typography variant="body2" sx={sectionTitleSx}>
              {requestS}
            </Typography>
            <SectionPromptIaScopeRequest
              input={input}
              empty={isEmpty}
              baseMapsCount={baseMaps.length}
              zooms={zooms}
              onZoomsChange={setZooms}
              kinds={kinds}
              selectedKindKeys={selectedKindKeys}
              onToggleKind={handleToggleKind}
              format={format}
              onFormatChange={setFormat}
              disabled={output.running}
            />
          </Box>
          <Divider />
          <Box sx={{ p: 1.5 }}>
            <Typography variant="body2" sx={sectionTitleSx}>
              {resultS}
            </Typography>
            <SectionPromptIaScopeResult
              output={output}
              scopeLabel={scopeLabel}
            />
          </Box>
        </Box>
      )}
    </BoxFlexVStretch>
  );
}
