import { useRef, useState } from "react";

import { useSelector } from "react-redux";

import { selectEnabledPluginModuleKeys } from "Features/scopeConfig/utils/scopeConfigSelectors";

import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import { Add, DeleteOutline, Download, Tune } from "@mui/icons-material";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import PageConfigLayout from "Features/scopeConfig/components/PageConfigLayout";
import useScopeConfigActions from "Features/scopeConfig/hooks/useScopeConfigActions";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";
import { getModuleIconComponent } from "Features/viewers/data/moduleIconsMap";

import DialogInstallPlugin from "./DialogInstallPlugin";

import useInstalledPluginActions from "../hooks/useInstalledPluginActions";
import { PLUGIN_PERMISSION_KEYS } from "../constants/pluginPermissions";
import parsePluginInstallManifest, {
  PLUGIN_INSTALL_ERRORS,
} from "../utils/parsePluginInstallManifest";
import { getPluginModuleKey } from "../utils/pluginKeys";
import {
  getPluginOrigin,
  selectInstalledPluginItems,
  selectOrgPluginItems,
} from "../utils/selectPlugins";

const MAX_FILE_BYTES = 500_000;

const rowSx = {
  display: "flex",
  alignItems: "center",
  gap: 1,
  py: 0.75,
  px: 1,
  borderTop: (theme) => `1px solid ${theme.palette.divider}`,
};

// What a manifest file looks like, offered as a download: the starting
// point of a plugin author.
const EXAMPLE_MANIFEST = {
  id: "mon-plugin",
  name: "Mon plugin",
  shortName: "Plugin",
  iconKey: "engineering",
  version: "0.1.0",
  apiVersion: "1",
  url: "https://example.org/mon-plugin/index.html",
  permissions: PLUGIN_PERMISSION_KEYS,
  surfaces: {
    panel: { url: "../index.html#surface=panel", width: 420 },
    main: { url: "../index.html#surface=main" },
    background: { url: "../index.html#surface=background" },
    tools: [
      {
        key: "synthese",
        label: "Synthèse",
        iconKey: "engineering",
        viewers: ["MAP", "THREED"],
        url: "../index.html#surface=tool:synthese",
      },
    ],
  },
  contributes: {
    listing: { label: "Mon plugin" },
    templates: [
      { key: "zone", label: "Zone", type: "POLYGON", color: "#1565c0" },
    ],
  },
};

function downloadExampleManifest() {
  const blob = new Blob([JSON.stringify(EXAMPLE_MANIFEST, null, 2)], {
    type: "application/json",
  });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = "bimboxa-plugin.json";
  link.click();
  URL.revokeObjectURL(href);
}

// "Généralités > Plugins" page of the Configuration dialog: the plugins the
// app knows — the ones of the organization (appConfig, read-only here) and
// the ones installed on this device from a manifest file — and, with a
// scope opened, their activation in that scope (same opt-in list as the
// module switches of "Modules & outils").
export default function PagePlugins() {
  // strings

  const appConfig = useAppConfig();
  const scopeS = appConfig?.strings?.scope?.nameSingular ?? "plan de repérage";

  const titleS = "Plugins";
  const subtitleS =
    "Applications tierces intégrées comme modules : chacune est servie par son auteur, à sa propre adresse, et dialogue avec le plan ouvert selon les autorisations accordées.";
  const listTitleS = "Plugins disponibles";
  const emptyS = "Aucun plugin pour le moment.";
  const addS = "Ajouter un plugin (fichier manifeste)";
  const orgS = "Organisation";
  const deviceS = "Installé sur cet appareil";
  const editS = "Modifier";
  const deleteS = "Supprimer";
  const enabledS = `Module actif (${scopeS} ouvert)`;
  const fileTitleS = "Fichier manifeste";
  const fileHelperS =
    "Un plugin s'ajoute à partir d'un seul fichier JSON : le manifeste publié par le plugin (bimboxa/bimboxa-plugin.json), complété de son adresse (« url ») et des autorisations demandées (« permissions »). Adresse et autorisations sont à confirmer à l'ajout.";
  const exampleS = "Télécharger un exemple";
  const deleteTitleS = "Supprimer le plugin";
  const cancelS = "Annuler";
  const errorsS = {
    INVALID_JSON: "Ce fichier n'est pas un fichier JSON lisible.",
    FILE_TOO_LARGE: "Ce fichier est trop volumineux pour un manifeste.",
    [PLUGIN_INSTALL_ERRORS.NOT_OBJECT]:
      "Ce fichier n'est pas un manifeste de plugin.",
    [PLUGIN_INSTALL_ERRORS.NO_ID]:
      "Le manifeste doit porter un identifiant (« id »).",
    [PLUGIN_INSTALL_ERRORS.TOO_LARGE]: "Le manifeste est trop volumineux.",
    ORG_KEY:
      "Un plugin de l'organisation porte déjà cet identifiant : il ne peut pas être remplacé.",
    SAVE_FAILED: "Le plugin n'a pas pu être enregistré sur cet appareil.",
  };

  // data

  const orgItems = useSelector(selectOrgPluginItems);
  const installedItems = useSelector(selectInstalledPluginItems);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const enabledModuleKeys = useSelector(selectEnabledPluginModuleKeys);
  const { toggleModule } = useScopeConfigActions();
  const { installPlugin, removePlugin } = useInstalledPluginActions();

  // state

  const inputRef = useRef(null);
  const [errorKey, setErrorKey] = useState(null);
  // { draft, isUpdate } while a plugin is reviewed
  const [review, setReview] = useState(null);
  const [itemToDelete, setItemToDelete] = useState(null);

  // helpers

  const isOrgKey = (key) => orgItems.some((item) => item.key === key);
  const rows = [
    ...orgItems
      .filter((item) => item?.key)
      .map((item) => ({ item, isOrg: true })),
    ...installedItems
      .filter((item) => !isOrgKey(item.key))
      .map((item) => ({ item, isOrg: false })),
  ];
  const isEnabled = (key) =>
    enabledModuleKeys.includes(getPluginModuleKey(key));

  // handlers

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    // same file again must trigger a new change event
    e.target.value = "";
    if (!file) return;
    setErrorKey(null);
    if (file.size > MAX_FILE_BYTES) return setErrorKey("FILE_TOO_LARGE");

    let raw;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      return setErrorKey("INVALID_JSON");
    }
    const { draft, error } = parsePluginInstallManifest(raw);
    if (error) return setErrorKey(error);
    if (isOrgKey(draft.key)) return setErrorKey("ORG_KEY");

    const installed = installedItems.find((item) => item.key === draft.key);
    setReview({
      // a new file for an installed plugin: its address and the permissions
      // already granted are kept when the file says nothing else
      draft: installed
        ? {
            ...draft,
            url: draft.url ?? installed.url,
            grantedPermissions: draft.requestedPermissions.length
              ? draft.grantedPermissions
              : installed.grantedPermissions,
          }
        : draft,
      isUpdate: false,
    });
  }

  function handleConfirmReview(item, { enableInScope }) {
    setReview(null);
    if (!installPlugin(item)) return setErrorKey("SAVE_FAILED");
    if (enableInScope && scopeId && !isEnabled(item.key))
      toggleModule(getPluginModuleKey(item.key));
  }

  function handleConfirmDelete() {
    const key = itemToDelete?.key;
    setItemToDelete(null);
    if (!key) return;
    // leave the scope's opt-in list clean: the module is gone
    if (scopeId && isEnabled(key)) toggleModule(getPluginModuleKey(key));
    removePlugin(key);
  }

  // render

  return (
    <PageConfigLayout title={titleS} subtitle={subtitleS}>
      <WhiteSectionGeneric>
        <Box sx={{ p: 1 }}>
          <WhiteSectionTitle>{listTitleS}</WhiteSectionTitle>
        </Box>

        {rows.length === 0 && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ px: 1, pb: 1 }}
          >
            {emptyS}
          </Typography>
        )}

        {rows.map(({ item, isOrg }) => {
          const Icon = getModuleIconComponent(item.iconKey, "engineering");
          const origin = getPluginOrigin(item);
          const caption = [
            isOrg ? orgS : deviceS,
            origin?.replace(/^https?:\/\//, ""),
            item.version ? `v${item.version}` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Box key={item.key} sx={rowSx}>
              <Icon sx={{ fontSize: 20, color: "text.secondary" }} />
              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography variant="body2" noWrap>
                  {item.label ?? item.key}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  sx={{ display: "block" }}
                >
                  {caption}
                </Typography>
              </Box>
              {!isOrg && (
                <>
                  <Tooltip title={editS}>
                    <IconButton
                      size="small"
                      onClick={() => setReview({ draft: item, isUpdate: true })}
                    >
                      <Tune sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={deleteS}>
                    <IconButton
                      size="small"
                      onClick={() => setItemToDelete(item)}
                    >
                      <DeleteOutline sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                </>
              )}
              {Boolean(scopeId) && (
                <Tooltip title={enabledS} placement="left">
                  <Switch
                    size="small"
                    checked={isEnabled(item.key)}
                    onChange={() => toggleModule(getPluginModuleKey(item.key))}
                  />
                </Tooltip>
              )}
            </Box>
          );
        })}

        {errorKey && (
          <Alert
            severity="error"
            onClose={() => setErrorKey(null)}
            sx={{ m: 1 }}
          >
            {errorsS[errorKey] ?? errorsS.INVALID_JSON}
          </Alert>
        )}

        <Box sx={{ p: 1 }}>
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleFileChange}
          />
          <Button
            size="small"
            startIcon={<Add />}
            onClick={() => inputRef.current?.click()}
            sx={{ textTransform: "none" }}
          >
            {addS}
          </Button>
        </Box>
      </WhiteSectionGeneric>

      <WhiteSectionGeneric>
        <Box sx={{ p: 1, display: "flex", flexDirection: "column", gap: 1 }}>
          <WhiteSectionTitle>{fileTitleS}</WhiteSectionTitle>
          <Typography variant="caption" color="text.secondary">
            {fileHelperS}
          </Typography>
          <Box>
            <Button
              size="small"
              startIcon={<Download />}
              onClick={downloadExampleManifest}
              sx={{ textTransform: "none" }}
            >
              {exampleS}
            </Button>
          </Box>
        </Box>
      </WhiteSectionGeneric>

      {review && (
        <DialogInstallPlugin
          draft={review.draft}
          isUpdate={review.isUpdate}
          scopeLabel={scopeId ? scopeS : null}
          onClose={() => setReview(null)}
          onConfirm={handleConfirmReview}
        />
      )}

      <Dialog
        open={Boolean(itemToDelete)}
        onClose={() => setItemToDelete(null)}
      >
        <DialogTitle>{deleteTitleS}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            {`« ${itemToDelete?.label ?? ""} » est retiré de cet appareil. Les annotations qu'il a créées restent dans les plans.`}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setItemToDelete(null)}>{cancelS}</Button>
          <Button color="error" onClick={handleConfirmDelete}>
            {deleteS}
          </Button>
        </DialogActions>
      </Dialog>
    </PageConfigLayout>
  );
}
