import { useEffect, useMemo, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import {
  triggerAnnotationsUpdate,
  triggerAnnotationTemplatesUpdate,
} from "Features/annotations/annotationsSlice";
import { triggerBusinessObjectsUpdate } from "Features/businessObjects/businessObjectsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { triggerListingsUpdate } from "Features/listings/listingsSlice";
import { triggerRelsPhaseAnnotationUpdate } from "Features/phasing/phasingSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { selectSelectedItems } from "Features/selection/selectionSlice";
import {
  setModuleEditorKey,
  setSelectedViewerKey,
} from "Features/viewers/viewersSlice";

import db from "App/db/db";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import usePluginManifests from "../hooks/usePluginManifests";

import { Box } from "@mui/material";

import createPluginBridge from "../services/createPluginBridge";
import ensurePluginTemplatesService from "../services/ensurePluginTemplatesService";
import { getPluginData, setPluginData } from "../services/pluginStorageService";
import { subscribePluginProcedures } from "../services/pluginProcedureBus";
import setPluginHostedAnnotationService, {
  PLUGIN_HOSTED_ACTION,
} from "../services/setPluginHostedAnnotationService";
import setPluginOutputsService from "../services/setPluginOutputsService";
import setPluginPhasingService from "../services/setPluginPhasingService";
import setPluginPropsService from "../services/setPluginPropsService";
import setPluginResultsService from "../services/setPluginResultsService";
import setPluginValueMapsService from "../services/setPluginValueMapsService";
import annotationToPluginShape from "../utils/annotationToPluginShape";
import {
  PLUGIN_MAIN_EDITOR_KEY,
  getPluginModuleKey,
  getPluginToolKey,
} from "../utils/pluginKeys";
import { getPluginOrigin } from "../utils/selectPlugins";

// The plugin runs on ITS OWN origin (different from the PWA's), so
// allow-same-origin only gives it its own storage — never the PWA's
// IndexedDB, session or DOM. It reaches Krto data through the bridge only.
const SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads";

const CHANGE_DEBOUNCE_MS = 400;

// A background surface has no screen: it is laid out off screen at a
// desktop size so the plugin's page behaves as usual.
const SX_VISIBLE = {
  width: 1,
  height: 1,
  border: "none",
  display: "block",
  bgcolor: "common.white",
};
const SX_BACKGROUND = {
  position: "fixed",
  left: -20000,
  top: 0,
  width: 1280,
  height: 800,
  border: "none",
  visibility: "hidden",
  pointerEvents: "none",
};

const byId = (items) => new Map((items ?? []).map((item) => [item.id, item]));

// One SURFACE of a plugin, embedded as an iframe, with the host side of the
// bridge. `surface` is { kind, key?, url }:
// - "main" / "panel": the plugin's module, full screen or docked beside
//   the plan. They see the annotations of the whole scope.
// - "tool" (right panel) and "background" (no screen, alive as long as the
//   plugin is enabled): they only see the annotations of the plugin's OWN
//   main listing, so the costly scope-wide hook never runs in the
//   background. The background surface also runs the plugin's procedures.
export default function PluginFrame({ plugin, surface }) {
  // data

  const dispatch = useDispatch();
  const origin = getPluginOrigin(plugin);
  const appConfig = useSelector((s) => s.appConfig.value);

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const project = useSelector((s) => s.projects.projectsById?.[projectId]);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const scope = useSelector((s) => s.scopes.scopesById?.[scopeId]);
  const selectedItems = useSelector(selectSelectedItems);

  // read by "ui.showSurface" (tool surfaces of the plugin)
  const manifests = usePluginManifests();
  const manifestRef = useRef(null);
  manifestRef.current = manifests[plugin.key] ?? null;

  const kind = surface?.kind ?? "main";
  const url = surface?.url ?? plugin.url;
  const isModuleSurface = kind === "main" || kind === "panel";

  // A tool / background surface only sees the annotations of the plugin's
  // own listings (the ones it declared: hypotheses, loads, reinforcement...).
  const ownListingIds = useLiveQuery(async () => {
    if (isModuleSurface || !projectId || !scopeId) return null;
    const listings = await db.listings
      .where("projectId")
      .equals(projectId)
      .toArray();
    return listings
      .filter(
        (l) =>
          !l.deletedAt && l.scopeId === scopeId && l.pluginKey === plugin.key
      )
      .map((l) => l.id);
  }, [isModuleSurface, projectId, scopeId, plugin.key]);

  const scopeAnnotations = useAnnotationsV2({
    caller: "PluginFrame",
    filterBySelectedScope: true,
    withQties: true,
    enabled: isModuleSurface || Boolean(ownListingIds?.length),
  });
  const annotations = useMemo(() => {
    if (isModuleSurface) return scopeAnnotations;
    const ids = new Set(ownListingIds ?? []);
    return (scopeAnnotations ?? []).filter((a) => ids.has(a.listingId));
  }, [isModuleSurface, scopeAnnotations, ownListingIds]);
  const annotationTemplates = useAnnotationTemplates();
  const { value: baseMaps } = useBaseMaps({ includeDetails: true }) ?? {};

  // state

  const iframeRef = useRef(null);
  const bridgeRef = useRef(null);
  const changeSignatureRef = useRef(null);

  // helpers

  const selectionKey = useMemo(
    () =>
      (selectedItems ?? [])
        .filter((item) => item?.nodeType === "ANNOTATION" && item.nodeId)
        .map((item) => item.nodeId)
        .join("|"),
    [selectedItems]
  );

  // Latest data, read by the bridge handlers at request time (the bridge is
  // created once per plugin + scope, not on every data change).
  const dataRef = useRef({});
  dataRef.current = {
    project,
    scope,
    annotations,
    annotationTemplates,
    baseMaps,
    appConfig,
    selectionKey,
  };

  const handlers = useMemo(() => {
    const getContext = () => {
      const { project, scope } = dataRef.current;
      return {
        project: project
          ? { id: project.id, name: project.name ?? null }
          : null,
        scope: scope ? { id: scope.id, name: scope.name ?? null } : null,
      };
    };

    const getSelection = () => {
      const { selectionKey } = dataRef.current;
      return { annotationIds: selectionKey ? selectionKey.split("|") : [] };
    };

    return {
      getContext,

      "context.get": getContext,

      "baseMaps.list": () =>
        (dataRef.current.baseMaps ?? []).map((baseMap) => ({
          id: baseMap.id,
          name: baseMap.name ?? null,
          meterByPx: baseMap.meterByPx ?? null,
          imageSize: baseMap.getImageSize?.() ?? null,
        })),

      "annotations.query": ({
        types,
        templateIds,
        templateKeys,
        baseMapId,
      } = {}) => {
        const { annotations, annotationTemplates, baseMaps } = dataRef.current;
        const baseMapById = byId(baseMaps);
        const templateById = byId(annotationTemplates);
        return (
          (annotations ?? [])
            // what the plugin drew itself (annotations.setOutputs) is not an
            // input: it would echo as a change of the plugin's own data
            .filter((a) => !a.pluginOutput)
            .filter((a) => !Array.isArray(types) || types.includes(a.type))
            .filter(
              (a) =>
                !Array.isArray(templateIds) ||
                templateIds.includes(a.annotationTemplateId)
            )
            .filter((a) => !baseMapId || a.baseMapId === baseMapId)
            .map((a) =>
              annotationToPluginShape(a, {
                baseMap: baseMapById.get(a.baseMapId),
                template: templateById.get(a.annotationTemplateId),
                pluginKey: plugin.key,
              })
            )
            .filter(
              (a) =>
                !Array.isArray(templateKeys) ||
                templateKeys.includes(a.pluginTemplateKey)
            )
        );
      },

      "annotations.setResults": async (params) => {
        const { updated } = await setPluginResultsService({
          pluginKey: plugin.key,
          params,
        });
        if (updated) dispatch(triggerAnnotationsUpdate());
        return { updated };
      },

      "annotations.setOutputs": async (params) => {
        const result = await setPluginOutputsService({
          projectId,
          scopeId,
          pluginKey: plugin.key,
          baseMaps: dataRef.current.baseMaps,
          params,
        });
        if (result.created || result.removed)
          dispatch(triggerAnnotationsUpdate());
        // the answer to a procedure the user launched: tell what it drew
        const count = result.created + result.kept;
        // an empty set that removed nothing (a clean-up at start): silent
        if (!count && !result.skipped && !result.removed) return result;
        dispatch(
          setToaster({
            message: result.skipped
              ? `${count} annotation(s) dessinée(s), ${result.skipped} ignorée(s) (fond de plan sans échelle ou gabarit inconnu).`
              : `${count} annotation(s) dessinée(s) par ${plugin.label ?? plugin.key}.`,
            severity: result.skipped ? "warning" : "success",
          })
        );
        return result;
      },

      // which template of an exclusive group is painted on a host
      "annotations.setHosted": async (params) => {
        const result = await setPluginHostedAnnotationService({
          projectId,
          scopeId,
          pluginKey: plugin.key,
          params,
        });
        if (result.action !== PLUGIN_HOSTED_ACTION.NONE)
          dispatch(triggerAnnotationsUpdate());
        return result;
      },

      // values of the plugin's fields on one of its annotations
      "annotations.setProps": async (params) => {
        const result = await setPluginPropsService({
          pluginKey: plugin.key,
          params,
        });
        if (result.updated) dispatch(triggerAnnotationsUpdate());
        return result;
      },

      // maps of one of the plugin's value-map listings (coloured meshes)
      "valueMaps.set": async (params) => {
        let result;
        try {
          result = await setPluginValueMapsService({
            projectId,
            scopeId,
            pluginKey: plugin.key,
            baseMaps: dataRef.current.baseMaps,
            params,
          });
        } catch (e) {
          // the user launched a procedure: never fail silently
          dispatch(
            setToaster({
              message: `Cartes non enregistrées : ${e?.message ?? e}`,
              isError: true,
            })
          );
          throw e;
        }
        if (result.stored || result.skipped)
          dispatch(
            setToaster({
              message: result.skipped
                ? `${result.stored} carte(s) calculée(s), ${result.skipped} ignorée(s) (fond de plan sans échelle ou données invalides).`
                : `${result.stored} carte(s) calculée(s) par ${plugin.label ?? plugin.key}.`,
              severity: result.skipped ? "warning" : "success",
            })
          );
        return result;
      },

      // phasing of the plugin's outputs: a PHASING listing, its phases and
      // the phases each output is present in
      "phasing.set": async (params) => {
        let result;
        try {
          result = await setPluginPhasingService({
            projectId,
            scopeId,
            pluginKey: plugin.key,
            appConfig: dataRef.current.appConfig,
            params,
          });
        } catch (e) {
          // the user launched a procedure: never fail silently
          dispatch(
            setToaster({
              message: `Phasage non enregistré : ${e?.message ?? e}`,
              isError: true,
            })
          );
          throw e;
        }
        if (result.changed) {
          if (result.created) dispatch(triggerListingsUpdate());
          dispatch(triggerBusinessObjectsUpdate());
          dispatch(triggerRelsPhaseAnnotationUpdate());
          dispatch(
            setToaster({
              message: `Phasage : ${result.phases} phase(s), ${result.assigned} annotation(s) phasée(s) par ${plugin.label ?? plugin.key}.`,
              severity: result.skipped ? "warning" : "success",
            })
          );
        }
        return result;
      },

      "templates.ensure": async (spec) => {
        const result = await ensurePluginTemplatesService({
          projectId,
          scopeId,
          pluginKey: plugin.key,
          appConfig: dataRef.current.appConfig,
          spec,
        });
        if (result.changed) {
          dispatch(triggerAnnotationTemplatesUpdate());
          // duplicate listings merged: annotations changed listing
          dispatch(triggerAnnotationsUpdate());
        }
        return {
          listingId: result.listingId,
          listings: result.listings,
          templates: result.templates,
        };
      },

      "selection.get": getSelection,

      // The plugin's module beside the plan ("panel") or full screen
      // ("main", e.g. to read its report). Opens the module when the call
      // comes from a tool used in another one.
      "ui.showSurface": ({ surface: target } = {}) => {
        // "tool:<key>": opens that tool of the plugin in the right panel
        if (typeof target === "string" && target.startsWith("tool:")) {
          const toolKey = target.slice(5);
          const tools = manifestRef.current?.tools ?? [];
          if (!tools.some((t) => t.key === toolKey)) return false;
          dispatch(
            setSelectedMenuItemKey(getPluginToolKey(plugin.key, toolKey))
          );
          return true;
        }
        dispatch(setSelectedViewerKey(getPluginModuleKey(plugin.key)));
        dispatch(
          setModuleEditorKey({
            moduleKey: getPluginModuleKey(plugin.key),
            editorKey: target === "main" ? PLUGIN_MAIN_EDITOR_KEY : "MAP",
          })
        );
        return true;
      },

      // A short message of the plugin shown as a Krto toast (e.g. why a
      // procedure the user launched could not run).
      "ui.notify": ({ message, severity } = {}) => {
        const text =
          typeof message === "string" ? message.trim().slice(0, 300) : "";
        if (!text) return false;
        const isError = severity === "error";
        dispatch(
          setToaster({
            message: `${plugin.label ?? plugin.key} — ${text}`,
            isError,
            severity: isError
              ? "error"
              : ["success", "warning", "info"].includes(severity)
                ? severity
                : "info",
          })
        );
        return true;
      },

      "storage.get": ({ key }) =>
        getPluginData({ scopeId, pluginKey: plugin.key, key }),

      "storage.set": ({ key, value }) =>
        setPluginData({
          scopeId,
          projectId,
          pluginKey: plugin.key,
          key,
          value,
        }),
    };
  }, [plugin.key, scopeId, projectId, dispatch]);

  // effects

  useEffect(() => {
    if (!origin) return undefined;

    const bridge = createPluginBridge({
      origin,
      grantedPermissions: plugin.grantedPermissions,
      handlers,
      getInit: () => ({
        plugin: { key: plugin.key },
        surface: { kind, key: surface?.key ?? null },
        selection: handlers["selection.get"](),
        ...handlers.getContext(),
      }),
      post: (message) =>
        iframeRef.current?.contentWindow?.postMessage(message, origin),
    });
    bridgeRef.current = bridge;

    function handleMessage(event) {
      // Only the frame's own window: another tab or frame of the same origin
      // must not be able to drive this bridge.
      if (event.source !== iframeRef.current?.contentWindow) return;
      bridge.handleMessage(event);
    }

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      bridgeRef.current = null;
    };
  }, [
    origin,
    plugin.key,
    plugin.grantedPermissions,
    handlers,
    kind,
    surface?.key,
  ]);

  useEffect(() => {
    bridgeRef.current?.emit("selection.changed", handlers["selection.get"]());
  }, [selectionKey, handlers]);

  // Procedures launched from a listing band: forwarded to the plugin by its
  // background surface only (one receiver, whatever else is open).
  useEffect(() => {
    if (kind !== "background") return undefined;
    return subscribePluginProcedures(plugin.key, (payload) =>
      Boolean(bridgeRef.current?.emit("procedure.run", payload))
    );
  }, [kind, plugin.key]);

  // "annotations.changed": only when what the plugin SEES changed. The
  // results it writes back (annotations.setResults) are not part of that
  // shape, so they never echo as a change.
  useEffect(() => {
    const timer = setTimeout(() => {
      const signature = JSON.stringify(handlers["annotations.query"]());
      if (signature === changeSignatureRef.current) return;
      const isFirst = changeSignatureRef.current === null;
      changeSignatureRef.current = signature;
      if (!isFirst) bridgeRef.current?.emit("annotations.changed");
    }, CHANGE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [annotations, annotationTemplates, baseMaps, handlers]);

  // render

  if (!origin || !url) return null;

  return (
    <Box
      component="iframe"
      // A new scope reloads the plugin: it restarts from that scope's data.
      key={`${plugin.key}:${scopeId}:${url}`}
      ref={iframeRef}
      src={url}
      title={plugin.label ?? plugin.key}
      sandbox={SANDBOX}
      referrerPolicy="no-referrer"
      aria-hidden={kind === "background" ? true : undefined}
      tabIndex={kind === "background" ? -1 : undefined}
      sx={kind === "background" ? SX_BACKGROUND : SX_VISIBLE}
    />
  );
}
