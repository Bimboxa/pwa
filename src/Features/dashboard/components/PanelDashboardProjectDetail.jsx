import { useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import { setSelectedScopeId } from "Features/scopes/scopesSlice";
import { setSelectedProjectId } from "Features/projects/projectsSlice";
import { setOpenScopeCreator } from "Features/scopeCreator/scopeCreatorSlice";
import { setSelectedProjectKeyInDashboard } from "../dashboardSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useIsMobile from "Features/layout/hooks/useIsMobile";
import useScopeFavorites from "Features/scopeFavorites/hooks/useScopeFavorites";
import useReorderScopes from "Features/scopes/hooks/useReorderScopes";
import useFetchProjectScopeConfigurations from "../hooks/useFetchProjectScopeConfigurations";
import useLinkProjectToReferentiel from "Features/projects/hooks/useLinkProjectToReferentiel";
import useDeleteProject from "Features/projects/hooks/useDeleteProject";
import useDownloadProjectExportZip from "Features/projects/hooks/useDownloadProjectExportZip";
import useOpenDashboardScope from "../hooks/useOpenDashboardScope";
import useLinkedProjectScopes from "../hooks/useLinkedProjectScopes";
import getDashboardScopeRows from "../utils/getDashboardScopeRows";

import {
  Box,
  Typography,
  Button,
  IconButton,
  Tooltip,
  CircularProgress,
} from "@mui/material";
import {
  Add,
  TouchApp,
  GridOn,
  Refresh,
  CloudQueue,
} from "@mui/icons-material";

import HeaderDashboardProject from "./HeaderDashboardProject";
import ListItemDashboardScope from "./ListItemDashboardScope";
import SectionDashboardLinkedProjectScopes from "./SectionDashboardLinkedProjectScopes";
import DialogDeleteScope from "Features/scopes/components/DialogDeleteScope";
import DialogDeleteRessource from "Features/layout/components/DialogDeleteRessource";
import DialogLinkProjectToReferentiel from "./DialogLinkProjectToReferentiel";
import DialogRenameProject from "./DialogRenameProject";
import BandLinkProjectToReferentiel from "./BandLinkProjectToReferentiel";

export default function PanelDashboardProjectDetail({ item }) {
  const dispatch = useDispatch();

  // data

  const appConfig = useAppConfig();
  const isMobile = useIsMobile();
  const {
    enabled: favoritesEnabled,
    isFavorite,
    toggleFavorite,
  } = useScopeFavorites();
  const {
    loading: remoteScopesLoading,
    canFetch: canFetchRemoteScopes,
    refresh: refreshRemoteScopes,
  } = useFetchProjectScopeConfigurations(item);
  const userConfigurations = useSelector(
    (s) => s.remoteScopeConfigurations.userConfigurations
  );
  const projectConfigurations = useSelector(
    (s) => s.remoteScopeConfigurations.projectConfigurations
  );

  const { detach } = useLinkProjectToReferentiel();
  const deleteProjectLocalData = useDeleteProject();
  const { download: downloadProjectData, loading: downloadingProjectData } =
    useDownloadProjectExportZip();
  const openScope = useOpenDashboardScope();
  // Krtos of the linked project (edx: the opportunité of a chantier)
  const linkedScopes = useLinkedProjectScopes(item);

  const selectedProjectId = useSelector((s) => s.projects.selectedProjectId);
  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  // link/detach only make sense when a référentiel is configured (edx)
  const hasReferentiel = Boolean(appConfig?.features?.masterProjects);

  // state

  const [deleteScopeId, setDeleteScopeId] = useState(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteLocalDataOpen, setDeleteLocalDataOpen] = useState(false);

  // strings

  const scopeS = appConfig?.strings?.scope?.nameSingular ?? "plan de repérage";
  const scopesS = appConfig?.strings?.scope?.namePlural ?? "plans de repérage";
  const noScopeInProjectS =
    appConfig?.strings?.scope?.noScopeInProject ??
    `Aucun ${scopeS} dans ce projet`;
  const createFirstScopeHintS =
    appConfig?.strings?.scope?.createFirstScopeHint ??
    `Créez le premier ${scopeS} pour commencer le repérage.`;
  const newScopeS =
    appConfig?.strings?.scope?.new ?? "Créer un plan de repérage";

  // helpers

  const rows = getDashboardScopeRows({
    item,
    projectConfigurations,
    userConfigurations,
    isFavorite,
  });

  const count = rows.length;

  // nudge band: installed project with no référentiel entity — same rules as
  // the « link to référentiel » entry of the header menu
  const showLinkBand = Boolean(
    hasReferentiel && item?.isLocal && item?.projectId && !item?.idMaster
  );

  // helpers - drag & drop reorder (local scopes only: a remote-only
  // configuration has no scope record to rank, it stays after the local ones)

  const reorderScopes = useReorderScopes();

  const sensors = useSensors(
    // 5px activation distance keeps plain clicks (open / star / trash) working.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const sortableScopeIds = rows.filter((r) => r.isLocal).map((r) => r.scopeId);

  // handlers

  const handleDragEnd = (event) => reorderScopes(event, item?.scopes);

  function handleToggleFavorite(row) {
    toggleFavorite({
      scopeId: row.scopeId,
      scopeName: row.name,
      projectName: item?.name,
      projectClientRef: item?.clientRef,
      projectType: item?.type,
    });
  }

  function handleOpen(row) {
    openScope({ row, projectId: item.projectId });
  }

  // the refresh covers the Krtos of the project AND of its linked project
  function handleRefresh() {
    refreshRemoteScopes();
    linkedScopes.refresh();
  }

  function handleNewKrto() {
    if (!item?.projectId) return;
    dispatch(setSelectedProjectId(item.projectId));
    dispatch(setOpenScopeCreator(true));
  }

  async function handleDetach() {
    if (!item?.projectId) return;
    try {
      await detach({ projectId: item.projectId });
      refreshRemoteScopes();
    } catch (error) {
      console.error("[dashboard] detach project error", error);
    }
  }

  function handleLinked() {
    setLinkOpen(false);
    refreshRemoteScopes();
  }

  function handleRenamed() {
    setRenameOpen(false);
    refreshRemoteScopes();
  }

  async function handleDeleteLocalData() {
    if (!item?.projectId) return;
    // reset the app selection BEFORE deleting, so live components stop
    // reading rows that are about to vanish
    const localScopeIds = item.scopes.map((s) => String(s.id));
    if (String(selectedProjectId) === String(item.projectId)) {
      dispatch(setSelectedProjectId(null));
    }
    if (localScopeIds.includes(String(selectedScopeId))) {
      dispatch(setSelectedScopeId(null));
    }
    await deleteProjectLocalData(item.projectId);
    setDeleteLocalDataOpen(false);
    // the local_<projectId> key no longer matches any item
    dispatch(setSelectedProjectKeyInDashboard(null));
  }

  // render — no selection

  if (!item) {
    return (
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: "text.secondary",
          bgcolor: "white",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
        }}
      >
        <TouchApp sx={{ fontSize: "3rem", color: "#d0d0dd" }} />
        <Typography sx={{ mt: 1.5, fontWeight: 600, color: "text.primary" }}>
          Sélectionnez un projet
        </Typography>
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          Ses {scopesS} s’afficheront ici.
        </Typography>
      </Box>
    );
  }

  // render

  return (
    <Box
      sx={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        bgcolor: "#fbfbfd",
        minWidth: 0,
        minHeight: 0,
        // phone: the outer card of the dashboard is the only frame
        ...(!isMobile && {
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
        }),
        overflow: "hidden",
      }}
    >
      <HeaderDashboardProject
        item={item}
        onClose={() => dispatch(setSelectedProjectKeyInDashboard(null))}
        onLink={hasReferentiel ? () => setLinkOpen(true) : null}
        onDetach={hasReferentiel ? handleDetach : null}
        onRename={() => setRenameOpen(true)}
        onDeleteLocalData={() => setDeleteLocalDataOpen(true)}
        onDownloadProjectData={() =>
          downloadProjectData({ projectId: item.projectId })
        }
        downloadingProjectData={downloadingProjectData}
      />

      {showLinkBand && (
        <BandLinkProjectToReferentiel onLink={() => setLinkOpen(true)} />
      )}

      {/* krtos bar */}
      <Box
        sx={{
          px: isMobile ? 2 : 3,
          py: 2,
          display: "flex",
          // phone: the title line, then the button on its own full-width line
          flexDirection: isMobile ? "column" : "row",
          alignItems: isMobile ? "stretch" : "center",
          justifyContent: "space-between",
          gap: isMobile ? 1.5 : 1,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="h6" noWrap>
            {scopesS}
          </Typography>
          <Typography
            variant="body2"
            noWrap
            sx={{ color: "text.secondary", flex: isMobile ? 1 : "none" }}
          >
            {count} élément{count > 1 ? "s" : ""}
          </Typography>
          {remoteScopesLoading ? (
            <Tooltip title={`Récupération des ${scopesS} distants…`}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  color: "text.secondary",
                }}
              >
                <CloudQueue sx={{ fontSize: "1rem" }} />
                <CircularProgress size={12} color="inherit" />
              </Box>
            </Tooltip>
          ) : (
            <Tooltip
              title={
                canFetchRemoteScopes
                  ? `Rechercher les ${scopesS} sur le serveur`
                  : `Recherche sur le serveur indisponible pour ce projet`
              }
            >
              <span>
                <IconButton
                  size="small"
                  onClick={handleRefresh}
                  disabled={!canFetchRemoteScopes}
                >
                  <Refresh sx={{ fontSize: "1.1rem" }} />
                </IconButton>
              </span>
            </Tooltip>
          )}
        </Box>
        <Button
          variant="contained"
          color="secondary"
          startIcon={<Add />}
          onClick={handleNewKrto}
          disabled={!item.projectId}
          sx={{
            flexShrink: 0,
            whiteSpace: "nowrap",
            ...(isMobile && { minHeight: 44, borderRadius: 99 }),
          }}
        >
          {newScopeS}
        </Button>
      </Box>

      {/* krtos list */}
      <Box
        sx={{
          flex: 1,
          overflowY: "auto",
          px: isMobile ? 2 : 3,
          pb: isMobile ? 2 : 3,
        }}
      >
        {count === 0 && remoteScopesLoading ? (
          <Box
            sx={{
              border: "1.5px dashed #dcdce6",
              borderRadius: 3,
              py: 7,
              textAlign: "center",
              color: "text.secondary",
              bgcolor: "white",
            }}
          >
            <CloudQueue sx={{ fontSize: "2.4rem", color: "#d0d0dd" }} />
            <Typography
              sx={{ mt: 1.5, fontWeight: 600, color: "text.primary" }}
            >
              Recherche des {scopesS} sur le serveur…
            </Typography>
            <CircularProgress size={20} sx={{ mt: 2 }} color="inherit" />
          </Box>
        ) : count === 0 ? (
          <Box
            sx={{
              border: "1.5px dashed #dcdce6",
              borderRadius: 3,
              py: 7,
              textAlign: "center",
              color: "text.secondary",
              bgcolor: "white",
            }}
          >
            <GridOn sx={{ fontSize: "2.4rem", color: "#d0d0dd" }} />
            <Typography
              sx={{ mt: 1.5, fontWeight: 600, color: "text.primary" }}
            >
              {noScopeInProjectS}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {createFirstScopeHintS}
            </Typography>
          </Box>
        ) : (
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              overflow: "hidden",
              bgcolor: "white",
            }}
          >
            <DndContext
              id="dashboard-scopes-dnd"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={sortableScopeIds}
                strategy={verticalListSortingStrategy}
              >
                {rows.map((row) => (
                  <ListItemDashboardScope
                    key={row.scopeId}
                    row={row}
                    onToggleFavorite={
                      favoritesEnabled ? handleToggleFavorite : undefined
                    }
                    onOpen={handleOpen}
                    onDelete={(r) => setDeleteScopeId(r.scopeId)}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </Box>
        )}

        <SectionDashboardLinkedProjectScopes
          item={item}
          linkedScopes={linkedScopes}
        />
      </Box>

      <DialogDeleteScope
        open={Boolean(deleteScopeId)}
        onClose={() => setDeleteScopeId(null)}
        scopeId={deleteScopeId}
      />

      <DialogDeleteRessource
        open={deleteLocalDataOpen}
        onClose={() => setDeleteLocalDataOpen(false)}
        onConfirmAsync={handleDeleteLocalData}
        message={`Toutes les données locales du projet "${item.name}" seront supprimées de cet appareil, y compris les modifications non synchronisées. Les ${scopesS} publiés sur le serveur resteront réinstallables.`}
      />

      <DialogLinkProjectToReferentiel
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        projectId={item.projectId}
        projectName={item.name}
        onLinked={handleLinked}
      />

      <DialogRenameProject
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        project={{
          id: item.projectId,
          name: item.name,
          clientRef: item.clientRef,
        }}
        onSaved={handleRenamed}
      />
    </Box>
  );
}
