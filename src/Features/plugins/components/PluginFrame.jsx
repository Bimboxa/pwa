import { useEffect, useMemo, useRef } from "react";

import { useSelector } from "react-redux";

import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";

import { Box } from "@mui/material";

import createPluginBridge from "../services/createPluginBridge";
import {
  getPluginData,
  setPluginData,
} from "../services/pluginStorageService";
import annotationToPluginShape from "../utils/annotationToPluginShape";
import { getPluginOrigin } from "../utils/selectPlugins";

// The plugin runs on ITS OWN origin (different from the PWA's), so
// allow-same-origin only gives it its own storage — never the PWA's
// IndexedDB, session or DOM. It reaches Krto data through the bridge only.
const SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads";

const byId = (items) => new Map((items ?? []).map((item) => [item.id, item]));

// One plugin, embedded as an iframe, with the host side of the bridge.
// Mounted only while its module is selected: the scope data hooks below are
// costly and must not run in the background.
export default function PluginFrame({ plugin }) {
  // data

  const origin = getPluginOrigin(plugin);

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const project = useSelector((s) => s.projects.projectsById?.[projectId]);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const scope = useSelector((s) => s.scopes.scopesById?.[scopeId]);

  const annotations = useAnnotationsV2({
    caller: "PluginFrame",
    filterBySelectedScope: true,
    withQties: true,
  });
  const annotationTemplates = useAnnotationTemplates();
  const { value: baseMaps } = useBaseMaps({ includeDetails: true }) ?? {};

  // state

  const iframeRef = useRef(null);
  // Latest data, read by the bridge handlers at request time (the bridge is
  // created once per plugin + scope, not on every data change).
  const dataRef = useRef({});
  dataRef.current = { project, scope, annotations, annotationTemplates, baseMaps };

  // helpers

  const handlers = useMemo(() => {
    const getContext = () => {
      const { project, scope } = dataRef.current;
      return {
        project: project ? { id: project.id, name: project.name ?? null } : null,
        scope: scope ? { id: scope.id, name: scope.name ?? null } : null,
      };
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

      "annotations.query": ({ types, templateIds, baseMapId } = {}) => {
        const { annotations, annotationTemplates, baseMaps } = dataRef.current;
        const baseMapById = byId(baseMaps);
        const templateById = byId(annotationTemplates);
        return (annotations ?? [])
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
            })
          );
      },

      "storage.get": ({ key }) =>
        getPluginData({ scopeId, pluginKey: plugin.key, key }),

      "storage.set": ({ key, value }) =>
        setPluginData({ scopeId, projectId, pluginKey: plugin.key, key, value }),
    };
  }, [plugin.key, scopeId, projectId]);

  // effects

  useEffect(() => {
    if (!origin) return undefined;

    const bridge = createPluginBridge({
      origin,
      grantedPermissions: plugin.grantedPermissions,
      handlers,
      getInit: () => ({ plugin: { key: plugin.key }, ...handlers.getContext() }),
      post: (message) =>
        iframeRef.current?.contentWindow?.postMessage(message, origin),
    });

    function handleMessage(event) {
      // Only the frame's own window: another tab or frame of the same origin
      // must not be able to drive this bridge.
      if (event.source !== iframeRef.current?.contentWindow) return;
      bridge.handleMessage(event);
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [origin, plugin.key, plugin.grantedPermissions, handlers]);

  // render

  if (!origin) return null;

  return (
    <Box
      component="iframe"
      // A new scope reloads the plugin: it restarts from that scope's data.
      key={`${plugin.key}:${scopeId}`}
      ref={iframeRef}
      src={plugin.url}
      title={plugin.label ?? plugin.key}
      sandbox={SANDBOX}
      referrerPolicy="no-referrer"
      sx={{
        width: 1,
        height: 1,
        border: "none",
        display: "block",
        bgcolor: "common.white",
      }}
    />
  );
}
