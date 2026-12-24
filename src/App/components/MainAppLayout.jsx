import { useEffect } from "react";

import { useSelector, useDispatch } from "react-redux";

import { setWindowHeight, setToaster } from "Features/layout/layoutSlice";

import { OwnershipError } from "App/db/ownership";

import useRemoteContainer from "Features/sync/hooks/useRemoteContainer";
import useDndSensors from "App/hooks/useDndSensors";
import useAutoRedirect from "App/hooks/useAutoRedirect";
import useAutoSelectListing from "Features/listings/hooks/useAutoSelectListing";
import useAutoSelectEnabledBaseMapOnScopeOpen from "Features/mapEditor/hooks/useAutoSelectEnabledBaseMapOnScopeOpen";
import useAutoLayoutOnboarding from "Features/onboarding/hooks/useAutoLayoutOnboarding";
import useAutoLayout from "Features/layout/hooks/useAutoLayout";
import useAutoSelectEntityId from "Features/entities/hooks/useAutoSelectEntityId";
import useApplyUrlParams from "Features/urlParams/hooks/useApplyUrlParams";

import { Box } from "@mui/material";

import { DndContext } from "@dnd-kit/core";

import LayoutDesktop from "Features/layout/components/LayoutDesktop";
import LayoutMobile from "Features/layout/components/LayoutMobile";
import ScopeGate from "Features/scopes/components/ScopeGate";

import DialogAutoRemoteContainerConnexion from "Features/sync/components/DialogAutoRemoteContainerConnexion";
import PageLanding from "Features/init/components/PageLanding";
import DialogAutoSelectScope from "Features/scopeSelector/components/DialogAutoSelectScope";
import Toaster from "Features/layout/components/Toaster";
import DialogBaseMapPointHeight from "Features/baseMapPointHeight/components/DialogBaseMapPointHeight";
import useAutoFetchOrgaDataFolder from "Features/orgaData/hooks/useAutoFetchOrgaDataFolder";
import DialogAutoListingsConfig from "Features/listingsConfig/components/DialogAutoListingsConfig";
import DialogAutoSyncTasks from "Features/sync/components/DialogAutoSyncTasks";
import DialogAutoDownloadListingsData from "Features/listingsConfig/components/DialogAutoDownloadListingsData";
import DialogAutoAddListing from "Features/listings/components/DialogAutoAddListing";
import DialogAutoScopeCreator from "Features/scopeCreator/components/DialogAutoScopeCreator";
import DialogBaseMapCreator from "Features/baseMapCreator/components/DialogBaseMapCreator";
import DialogReloadScene3dBaseMap from "Features/scene3d/components/DialogReloadScene3dBaseMap";
import DialogEditAnnotationTable from "Features/tableAnnotations/components/DialogEditAnnotationTable";
import SyncDialogsContainer from "Features/remoteScopeConfigurations/components/SyncDialogsContainer";
import ProfileLinesSourceSync from "Features/elevation/components/ProfileLinesSourceSync";
import PathArraySync from "Features/pathArray/components/PathArraySync";
import SystemsSync from "Features/systems/components/SystemsSync";
import ComponentsSync from "Features/annotationComponents/components/ComponentsSync";
import HostPartsSync from "Features/hostParts/components/HostPartsSync";
import NomenclaturesSync from "Features/annotationNomenclatures/components/NomenclaturesSync";

export default function MainAppLayout() {
  const dispatch = useDispatch();

  // auto

  useAutoFetchOrgaDataFolder();
  useAutoRedirect();
  useAutoSelectListing();
  useAutoSelectEnabledBaseMapOnScopeOpen();
  //useAutoLayoutOnboarding();
  useAutoLayout();
  useAutoSelectEntityId();
  useApplyUrlParams();

  // data

  const deviceType = useSelector((s) => s.layout.deviceType);
  const sensors = useDndSensors();

  const openLandingPage = useSelector((s) => s.init.openLandingPage);
  const warningWasShowed = useSelector((s) => s.init.warningWasShowed);
  const remoteContainer = useRemoteContainer();

  // effect

  useEffect(() => {
    function handleResize() {
      dispatch(setWindowHeight(window.innerHeight));
    }

    // Set initial height
    handleResize();

    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Ownership / read-only scope violations thrown by the db layer can bubble
  // up from any write path (draw commit, forms, dialogs) — surface them as a
  // toast instead of an unhandled rejection.
  useEffect(() => {
    function handleRejection(event) {
      // Dexie wraps hook errors: the OwnershipError may be the reason itself
      // or nested in reason.inner / reason.failures.
      const reason = event.reason;
      const error =
        reason instanceof OwnershipError
          ? reason
          : reason?.inner instanceof OwnershipError
            ? reason.inner
            : null;
      if (!error) return;
      event.preventDefault();
      dispatch(setToaster({ message: error.message, isError: true }));
    }

    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return (
    <DndContext sensors={sensors}>
      <Box
        sx={{
          position: "fixed",
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          display: "flex",
        }}
      >
        <ScopeGate>
          {deviceType === "DESKTOP" && <LayoutDesktop />}
          {deviceType === "MOBILE" && <LayoutMobile />}
        </ScopeGate>
      </Box>
      <Toaster />
      <DialogBaseMapPointHeight />
      <PageLanding />
      {/* {!openLandingPage && (warningWasShowed || !remoteContainer) && (
        <DialogAutoSelectScope />
      )} */}
      {!openLandingPage && <DialogAutoRemoteContainerConnexion />}
      {/*<DialogAutoListingsConfig />*/}
      {/* <DialogAutoDownloadListingsData /> */}
      <DialogAutoSyncTasks />
      <DialogAutoAddListing />
      <DialogAutoScopeCreator />
      <DialogReloadScene3dBaseMap />
      <DialogEditAnnotationTable />
      <DialogBaseMapCreator />
      <SyncDialogsContainer />
      <ProfileLinesSourceSync />
      <PathArraySync />
      <SystemsSync />
      <ComponentsSync />
      <HostPartsSync />
      <NomenclaturesSync />
    </DndContext>
  );
}
