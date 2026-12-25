import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import {
  setSelectedScopeId,
  setScopeOpeningSource,
} from "Features/scopes/scopesSlice";
import { setSelectedProjectId } from "Features/projects/projectsSlice";
import { setSelectedProjectKeyInDashboard } from "../dashboardSlice";

import useDashboardRemoteSearch from "../hooks/useDashboardRemoteSearch";
import useDashboardProjectItems from "../hooks/useDashboardProjectItems";
import useFavoriteKrtoItems from "../hooks/useFavoriteKrtoItems";
import useScopeFavorites from "Features/scopeFavorites/hooks/useScopeFavorites";
import useDailyScopes from "Features/dailyScopes/hooks/useDailyScopes";
import useScopeConfigurationsByUser from "Features/remoteScopeConfigurations/hooks/useScopeConfigurationsByUser";
import useCreateProject from "Features/projects/hooks/useCreateProject";
import useIsMobile from "Features/layout/hooks/useIsMobile";
import useIsLandscape from "Features/layout/hooks/useIsLandscape";

import db from "App/db/db";

import { Box, Button } from "@mui/material";
import { ArrowBack } from "@mui/icons-material";

import BackgroundDashboard from "./BackgroundDashboard";
import PanelDashboardProjects from "./PanelDashboardProjects";
import PanelDashboardProjectDetail from "./PanelDashboardProjectDetail";
import SectionFavoriteKrtos from "./SectionFavoriteKrtos";
import SectionDailyScopes from "./SectionDailyScopes";

import { PAGE_BG, CARD_BORDER } from "../utils/dashboardStyles";

export default function SectionDashboardMasterDetail() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // strings

  const backS = "Projets";

  // data

  const getScopeConfigurationsByUser = useScopeConfigurationsByUser();
  const createProject = useCreateProject();
  const {
    enabled: favoritesEnabled,
    removeFavorite,
    fetchFavorites,
  } = useScopeFavorites();
  const { enabled: dailyScopesEnabled } = useDailyScopes();
  const favoriteItems = useFavoriteKrtoItems();

  const selectedKey = useSelector(
    (s) => s.dashboard.selectedProjectKeyInDashboard
  );

  // Phone in portrait: one column, the page scrolls as a whole and the
  // project detail replaces the list (with a back button). Phone in
  // landscape keeps the two columns, with tighter paddings.
  const isMobile = useIsMobile();
  const isLandscape = useIsLandscape();
  const stacked = isMobile && !isLandscape;

  // state

  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState(null); // project type key (filterByType options) | null
  const [myKrtosLoading, setMyKrtosLoading] = useState(false);
  const [installingKey, setInstallingKey] = useState(null);
  const [favoritesRefreshing, setFavoritesRefreshing] = useState(false);

  // items

  const {
    remoteProjects,
    remoteScopeConfigs,
    loading: remoteSearchLoading,
  } = useDashboardRemoteSearch(searchText, typeFilter);

  const { items, cloudItems, selectedItem } = useDashboardProjectItems({
    searchText,
    typeFilter,
    remoteProjects,
    remoteScopeConfigs,
  });

  // handlers

  async function handleSelectItem(item, options) {
    // clicking the selected row again deselects it
    const toggle = !options?.noToggle;
    if (toggle && item.key === selectedKey) {
      dispatch(setSelectedProjectKeyInDashboard(null));
      return;
    }

    if (item.isLocal) {
      dispatch(setSelectedProjectKeyInDashboard(item.key));
      return;
    }

    // remote project — install it locally (Dexie), then select it
    try {
      setInstallingKey(item.key);

      // the configurations' projectIdClient is the original (immutable) local
      // project id — the reinstalled project MUST reuse it, so later imports
      // and remote configs keep matching the same project row
      const projectIdClient =
        item.projectIdClient ??
        item.remoteConfigs?.find((c) => c.projectIdClient)?.projectIdClient ??
        null;

      console.log("[dashboard] install project", {
        projectIdClient,
        clientRef: item.clientRef,
        remoteConfigsCount: item.remoteConfigs?.length ?? 0,
      });

      let project = projectIdClient
        ? await db.projects.get(String(projectIdClient))
        : null;
      if (!project && item.clientRef) {
        project = await db.projects
          .where("clientRef")
          .equals(item.clientRef)
          .first();
      }

      if (!project) {
        project = await createProject({
          id: projectIdClient ? String(projectIdClient) : undefined,
          name: item.name,
          clientRef: item.clientRef,
          type: item.type,
          idMaster: item.idMaster,
          linkedIdMasters: item.linkedIdMasters,
        });
      }

      if (project) {
        dispatch(setSelectedProjectKeyInDashboard(`local_${project.id}`));
        setSearchText("");
      }
    } catch (error) {
      console.error("[dashboard] install project error", error);
    } finally {
      setInstallingKey(null);
    }
  }

  function handleOpenFavorite(favorite) {
    const targetKey = favorite.projectKey;
    const item =
      items.find((i) => i.key === targetKey) ??
      cloudItems.find((i) => i.key === targetKey);
    if (item) {
      handleSelectItem(item, { noToggle: true });
    } else if (favorite.isLocal) {
      dispatch(setSelectedProjectKeyInDashboard(targetKey));
    }
  }

  // opens the krto directly from the favorite vignette (mirrors the
  // project-detail scope row click)
  function handleOpenKrto(favorite) {
    // opened from its own project: no opening source (see scopesSlice)
    dispatch(setScopeOpeningSource(null));
    if (favorite.isLocal) {
      dispatch(setSelectedScopeId(favorite.scopeId));
      if (favorite.projectId != null) {
        dispatch(setSelectedProjectId(favorite.projectId));
      }
      navigate("/");
    } else {
      // remote krto — install & open via the existing loader route
      navigate(`/scopes/${favorite.scopeId}`);
    }
  }

  function handleUnfavorite(favorite) {
    removeFavorite(favorite.scopeId);
  }

  async function handleRefreshFavorites() {
    setFavoritesRefreshing(true);
    await fetchFavorites();
    setFavoritesRefreshing(false);
  }

  async function handleFetchMyKrtos() {
    try {
      setMyKrtosLoading(true);
      await getScopeConfigurationsByUser();
    } catch (error) {
      // endpoint may not be live yet — degrade silently
      console.error("[dashboard] fetch my krtos error", error);
    } finally {
      setMyKrtosLoading(false);
    }
  }

  // render

  return (
    <Box
      sx={{
        flex: 1,
        display: "flex",
        flexDirection: stacked ? "column" : "row",
        minHeight: 0,
        position: "relative",
        overflowX: "hidden",
        overflowY: stacked ? "auto" : "hidden",
        bgcolor: PAGE_BG,
      }}
    >
      <BackgroundDashboard />
      {!(stacked && selectedItem) && (
        <PanelDashboardProjects
          stacked={stacked}
          searchText={searchText}
          onSearchTextChange={setSearchText}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          items={items}
          cloudItems={cloudItems}
          selectedKey={selectedKey}
          installingKey={installingKey}
          onSelectItem={handleSelectItem}
          onFetchMyKrtos={handleFetchMyKrtos}
          myKrtosLoading={myKrtosLoading}
          remoteSearchLoading={remoteSearchLoading}
        />
      )}
      {/* right side: project detail (inset panel) or, when no project is
          selected, the favorites + daily scopes sections (each one opt-in
          via features.<key>.enabled in the app config) */}
      <Box
        sx={{
          flex: stacked ? "1 0 auto" : "1 1 50%",
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          p: 2,
          px: isMobile ? 2 : 4,
          pt: isMobile ? 2 : 6,
          position: "relative",
          overflowY: stacked ? "visible" : "auto",
        }}
      >
        {stacked && selectedItem && (
          <Box sx={{ pb: 1 }}>
            <Button
              color="secondary"
              startIcon={<ArrowBack />}
              onClick={() => dispatch(setSelectedProjectKeyInDashboard(null))}
              sx={{ height: 44, fontWeight: 600 }}
            >
              {backS}
            </Button>
          </Box>
        )}
        {selectedItem ? (
          <Box
            sx={{
              flex: 1,
              display: "flex",
              minHeight: 0,
              bgcolor: "white",
              border: `1px solid ${CARD_BORDER}`,
              borderRadius: 4,
              boxShadow: "0 2px 10px rgba(28,27,26,.06)",
              overflow: "hidden",
              p: isMobile ? 0 : 1,
            }}
          >
            <PanelDashboardProjectDetail item={selectedItem} />
          </Box>
        ) : (
          <>
            {favoritesEnabled && (
              <SectionFavoriteKrtos
                favorites={favoriteItems}
                onOpen={handleOpenFavorite}
                onOpenKrto={handleOpenKrto}
                onUnfavorite={handleUnfavorite}
                onRefresh={handleRefreshFavorites}
                refreshing={favoritesRefreshing}
              />
            )}
            {dailyScopesEnabled && <SectionDailyScopes />}
          </>
        )}
      </Box>
    </Box>
  );
}
