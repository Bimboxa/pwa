import { useDispatch, useSelector } from "react-redux";

import {
  setLastSyncedRemoteConfigurationVersion,
  setLastSyncAt,
  setPushing,
} from "../remoteScopeConfigurationsSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";
import useSelectedProject from "Features/projects/hooks/useSelectedProject";

import resolveUrl from "Features/appConfig/utils/resolveUrl";
import resolveBodyTemplate from "Features/appConfig/utils/resolveBodyTemplate";
import createKrtoZip from "Features/krtoFile/services/createKrtoZip";
import computeScopeStats from "../services/computeScopeStats";
import resolveRoute from "../utils/resolveRoute";
import formatHttpErrorBody from "../utils/formatHttpErrorBody";

import getDebugAuthFromLocalStorage from "Features/auth/services/getDebugAuthFromLocalStorage";

export default function usePushRemoteScopeConfiguration() {
  const dispatch = useDispatch();

  // data

  const appConfig = useAppConfig();
  const jwt = useSelector((s) => s.auth.jwt);
  let userProfile = useSelector((s) => s.auth.userProfile);
  const { value: scope } = useSelectedScope();
  let { value: project } = useSelectedProject();

  // helpers

  project = { ...project, type: project?.type ?? "PROJECT" };

  const debugAuth = getDebugAuthFromLocalStorage();
  userProfile = {
    ...userProfile,
    trigram: userProfile?.trigram ?? debugAuth?.trigram,
    idMaster: userProfile?.idMaster ?? debugAuth?.userIdMaster,
  };

  // config

  const pushConfig = appConfig?.features?.remoteScopeConfigurations?.push;

  // push

  const push = async (existingFile) => {
    dispatch(setPushing(true));
    try {
      if (!pushConfig)
        throw new Error(
          "Push config manquante (remoteScopeConfigurations.push)"
        );
      if (!scope) throw new Error("Aucun scope sélectionné");
      if (!project) throw new Error("Aucun projet sélectionné");
      // Temporary editing project of a drawn title block
      // (Features/drawnTitleBlocks): device-local, never saved remotely.
      if (project.isTitleBlockEditor)
        throw new Error(
          "Projet temporaire d'édition de cartouche : pas d'enregistrement distant"
        );

      const fetchParams = pushConfig.fetchParams;
      if (!fetchParams)
        throw new Error("fetchParams manquant dans la config push");

      // 1. Créer le fichier ZIP (or use pre-generated one)
      const file = existingFile ?? (await createKrtoZip(scope.id));

      // 2. Résoudre l'URL (avec {{scopeId}} dans la route)
      const urlConfig = {
        ...fetchParams.url,
        route: resolveRoute(fetchParams.url.route, { scopeId: scope.id }),
      };
      const resolvedUrl = resolveUrl(urlConfig);

      // 3. Construire le body en FormData
      // Content stats (dashboard badges) travel inside the backend's existing
      // metaData field, as a JSON string. A stats failure must not block the
      // save — an undefined metaData is simply dropped from the body.
      let metaData;
      try {
        const stats = await computeScopeStats(scope.id);
        metaData = JSON.stringify(stats);
      } catch (error) {
        console.error("[usePushRemoteScopeConfiguration] stats error", error);
      }
      const context = { scope, project, userProfile, file, metaData };
      const body = resolveBodyTemplate(fetchParams.body, context);
      const formData = new FormData();
      Object.entries(body).forEach(([key, value]) =>
        formData.append(key, value)
      );

      // debug : log du FormData en objet lisible
      const debugBody = {};
      for (const [key, value] of formData.entries()) {
        debugBody[key] =
          value instanceof File
            ? `[File: ${value.name}, ${value.size} bytes, ${value.type}]`
            : value;
      }
      console.log("[usePushRemoteScopeConfiguration] formData", debugBody);

      // 4. Requête POST
      console.log("[usePushRemoteScopeConfiguration] pushing to", resolvedUrl);

      const response = await fetch(resolvedUrl, {
        method: fetchParams.method || "POST",
        headers: {
          ...(jwt && { Authorization: `Bearer ${jwt}` }),
        },
        body: formData,
      });

      if (!response.ok) {
        // Surface the backend's reason (ASP.NET problem details: field
        // validation errors, title/detail) so the save toaster says which
        // parameter was rejected instead of a bare status code.
        const bodyText = await response.text().catch(() => "");
        const detail = formatHttpErrorBody(bodyText);
        console.error(
          "[usePushRemoteScopeConfiguration] response body",
          bodyText
        );
        throw new Error(
          `Erreur HTTP: ${response.status} pour l'url ${resolvedUrl}` +
            (detail ? ` — ${detail}` : "")
        );
      }

      const data = await response.json();
      console.log("[usePushRemoteScopeConfiguration] response", data);

      // 5. Mettre à jour la version synchronisée
      if (data?.version) {
        dispatch(setLastSyncedRemoteConfigurationVersion(data.version));
      }
      dispatch(setLastSyncAt(Date.now()));

      return data;
    } catch (error) {
      console.error("[usePushRemoteScopeConfiguration] error", error);
      throw error;
    } finally {
      dispatch(setPushing(false));
    }
  };

  return push;
}
