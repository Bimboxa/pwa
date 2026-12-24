import { configureStore } from "@reduxjs/toolkit";

import appConfigReducer from "Features/appConfig/appConfigSlice";
import tableAnnotationsReducer from "Features/tableAnnotations/tableAnnotationsSlice";
import annotationNomenclaturesReducer from "Features/annotationNomenclatures/annotationNomenclaturesSlice";
import authReducer from "Features/auth/authSlice";
import initReducer from "Features/init/initSlice";
import servicesCredentialsReducer from "Features/servicesCredentials/servicesCredentialsSlice";
import settingsReducer from "Features/settings/settingsSlice";
import syncReducer from "Features/sync/syncSlice";
import dashboardReducer from "Features/dashboard/dashboardSlice";
import layoutReducer from "Features/layout/layoutSlice";
import leftPanelReducer from "Features/leftPanel/leftPanelSlice";
import listPanelReducer from "Features/listPanel/listPanelSlice";
import rightPanelReducer from "Features/rightPanel/rightPanelSlice";
import contextMenuReducer from "Features/contextMenu/contextMenuSlice";
import onboardingReducer from "Features/onboarding/onboardingSlice";
import startingReducer from "Features/starting/startingSlice";
import masterProjectsReducer from "Features/masterProjects/masterProjectsSlice";
import masterProjectPicturesReducer from "Features/masterProjectPictures/masterProjectPicturesSlice";
import projectsReducer from "Features/projects/projectsSlice";
import scopesReducer from "Features/scopes/scopesSlice";
import scopeConfigReducer from "Features/scopeConfig/scopeConfigSlice";
import pluginsReducer from "Features/plugins/pluginsSlice";
import versionsReducer from "Features/versions/versionsSlice";
import scopeCreatorReducer from "Features/scopeCreator/scopeCreatorSlice";
import scopeSelectorReducer from "Features/scopeSelector/scopeSelectorSlice";
import baseMapViewsReducer from "Features/baseMapViews/baseMapViewsSlice";
import baseMapsReducer from "Features/baseMaps/baseMapsSlice";
import listingsConfigReducer from "Features/listingsConfig/listingsConfigSlice";
import viewersReducer from "Features/viewers/viewersSlice";
import listingsReducer from "Features/listings/listingsSlice";
import entitiesReducer from "Features/entities/entitiesSlice";
import entityPropsReducer from "Features/entityProps/entityPropsSlice";
import zonesReducer from "Features/zones/zonesSlice";
import zoningsReducer from "Features/zonings/zoningsSlice";
import businessObjectsReducer from "Features/businessObjects/businessObjectsSlice";
import planningReducer from "Features/planning/planningSlice";
import photoPlansReducer from "Features/photoPlans/photoPlansSlice";
import relsZoneEntityReducer from "Features/relsZoneEntity/relsZoneEntitySlice";
import locatedEntitiesReducer from "Features/locatedEntities/locatedEntitiesSlice";
import pointsReducer from "Features/points/pointsSlice";
import annotationsReducer from "Features/annotations/annotationsSlice";
import markersReducer from "Features/markers/markersSlice";
import bgImageReducer from "Features/bgImage/bgImageSlice";
import threedEditorReducer from "Features/threedEditor/threedEditorSlice";
import mapEditorReducer from "Features/mapEditor/mapEditorSlice";
import smartDetectReducer from "Features/smartDetect/smartDetectSlice";
import reportsReducer from "Features/reports/reportsSlice";
import resourcesReducer from "Features/resources/resourcesSlice";
import blueprintsReducer from "Features/blueprints/blueprintsSlice";
import selectionReducer from "Features/selection/selectionSlice";
import baseMapCreatorReducer from "Features/baseMapCreator/baseMapCreatorSlice";
import baseMapEditorReducer from "Features/baseMapEditor/baseMapEditorSlice";
import remoteScopeConfigurationsReducer, {
  syncedVersionPersistMiddleware,
} from "Features/remoteScopeConfigurations/remoteScopeConfigurationsSlice";
import scopeFavoritesReducer from "Features/scopeFavorites/scopeFavoritesSlice";
import dailyScopesReducer from "Features/dailyScopes/dailyScopesSlice";
//
import chatReducer from "Features/chat/chatSlice";
import localLlmReducer from "Features/localLlm/localLlmSlice";
import showerReducer from "Features/shower/showerSlice";
//
import gapiReducer from "Features/gapi/gapiSlice";
import dropboxReducer from "Features/dropbox/dropboxSlice";
//
import opencvReducer from "Features/opencv/opencvSlice";
//
import portfoliosReducer from "Features/portfolios/portfoliosSlice";
import portfolioPagesReducer from "Features/portfolioPages/portfolioPagesSlice";
import portfolioBaseMapContainersReducer from "Features/portfolioBaseMapContainers/portfolioBaseMapContainersSlice";
//
import adminEditorReducer from "Features/adminEditor/adminEditorSlice";
//
import annotationsAutoReducer from "Features/annotationsAuto/annotationsAutoSlice";
import layersReducer from "Features/layers/layersSlice";
import popperMapListingsReducer from "Features/popperMapListings/popperMapListingsSlice";
import sectionBaseMapPlacementReducer from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import blankBaseMapPlacementReducer from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import revolveReducer from "Features/threedRevolve/revolveSlice";
import rectOpeningReducer from "Features/threedRectOpening/rectOpeningSlice";
import offsetZoneMoveReducer from "Features/offsetZones/offsetZoneMoveSlice";
import baseMapTracesReducer from "Features/baseMapTraces/baseMapTracesSlice";
import popperImagesReducer from "Features/popperImages/popperImagesSlice";
import orthophotosReducer from "Features/orthophotos/orthophotosSlice";
import reconstruction3dReducer from "Features/reconstruction3d/reconstruction3dSlice";
import commandsToolbarReducer from "Features/commandsToolbar/commandsToolbarSlice";
import editorGridReducer from "Features/editorGrid/editorGridSlice";
import scaleFigureReducer from "Features/scaleFigure/scaleFigureSlice";
import referencePointsReducer from "Features/referencePoints/referencePointsSlice";
import anchorNetworksReducer from "Features/anchorNetworks/anchorNetworksSlice";
import valueMapsReducer from "Features/valueMaps/valueMapsSlice";
import duplicatesDetectionReducer from "Features/duplicatesDetection/duplicatesDetectionSlice";
import panelDrawingReducer from "Features/panelDrawing/panelDrawingSlice";
import photosReducer from "Features/photos/photosSlice";
import commentsReducer from "Features/comments/commentsSlice";
import elevationReducer from "Features/elevation/elevationSlice";
import meshReducer from "Features/mesh/meshSlice";
import povReducer from "Features/pov/povSlice";
import urlParamsReducer from "Features/urlParams/urlParamsSlice";
import notesAppReducer from "Features/notesApp/notesAppSlice";
import assistantRelayReducer from "Features/assistantRelay/assistantRelaySlice";
import aiSessionsReducer from "Features/aiSessions/aiSessionsSlice";
import scopeVisibilityReducer from "Features/scopeVisibility/scopeVisibilitySlice";
import baseMapsGridReducer from "Features/baseMapsGrid/baseMapsGridSlice";
import pdfEditorReducer from "Features/pdfEditor/pdfEditorSlice";
import scene3dReducer from "Features/scene3d/scene3dSlice";
import meshPaintReducer from "Features/meshPaint/meshPaintSlice";
import hiddenAnnotationsReducer from "Features/hiddenAnnotations/hiddenAnnotationsSlice";
import phasingReducer from "Features/phasing/phasingSlice";
import scopeVisibilityPersistMiddleware from "Features/scopeVisibility/scopeVisibilityPersistMiddleware";

import { syncTabsMiddleware, initSyncTabsListener } from "./syncTabsMiddleware";
import { startTabsRegistry } from "./tabsRegistry";

const store = configureStore({
  reducer: {
    appConfig: appConfigReducer,
    auth: authReducer,
    init: initReducer,
    servicesCredentials: servicesCredentialsReducer,
    settings: settingsReducer,
    sync: syncReducer,
    dashboard: dashboardReducer,
    layout: layoutReducer,
    onboarding: onboardingReducer,
    starting: startingReducer,
    leftPanel: leftPanelReducer,
    listPanel: listPanelReducer,
    rightPanel: rightPanelReducer,
    contextMenu: contextMenuReducer,
    masterProjects: masterProjectsReducer,
    masterProjectPictures: masterProjectPicturesReducer,
    projects: projectsReducer,
    scopes: scopesReducer,
    scopeConfig: scopeConfigReducer,
    plugins: pluginsReducer,
    versions: versionsReducer,
    scopeCreator: scopeCreatorReducer,
    scopeSelector: scopeSelectorReducer,
    listingsConfig: listingsConfigReducer,
    baseMapViews: baseMapViewsReducer,
    baseMaps: baseMapsReducer,
    listings: listingsReducer,
    entities: entitiesReducer,
    entityProps: entityPropsReducer,
    zones: zonesReducer,
    zonings: zoningsReducer,
    businessObjects: businessObjectsReducer,
    planning: planningReducer,
    photoPlans: photoPlansReducer,
    relsZoneEntity: relsZoneEntityReducer,
    locatedEntities: locatedEntitiesReducer,
    viewers: viewersReducer,
    points: pointsReducer,
    annotations: annotationsReducer,
    markers: markersReducer,
    bgImage: bgImageReducer,
    threedEditor: threedEditorReducer,
    scene3d: scene3dReducer,
    meshPaint: meshPaintReducer,
    hiddenAnnotations: hiddenAnnotationsReducer,
    phasing: phasingReducer,
    mapEditor: mapEditorReducer,
    tableAnnotations: tableAnnotationsReducer,
    annotationNomenclatures: annotationNomenclaturesReducer,
    smartDetect: smartDetectReducer,
    reports: reportsReducer,
    resources: resourcesReducer,
    blueprints: blueprintsReducer,
    selection: selectionReducer,
    opencv: opencvReducer,
    baseMapCreator: baseMapCreatorReducer,
    baseMapEditor: baseMapEditorReducer,
    remoteScopeConfigurations: remoteScopeConfigurationsReducer,
    scopeFavorites: scopeFavoritesReducer,
    dailyScopes: dailyScopesReducer,
    //
    chat: chatReducer,
    localLlm: localLlmReducer,
    shower: showerReducer,
    //
    gapi: gapiReducer,
    dropbox: dropboxReducer,
    //
    portfolios: portfoliosReducer,
    portfolioPages: portfolioPagesReducer,
    portfolioBaseMapContainers: portfolioBaseMapContainersReducer,
    //
    adminEditor: adminEditorReducer,
    //
    annotationsAuto: annotationsAutoReducer,
    //
    layers: layersReducer,
    popperMapListings: popperMapListingsReducer,
    sectionBaseMapPlacement: sectionBaseMapPlacementReducer,
    blankBaseMapPlacement: blankBaseMapPlacementReducer,
    revolve: revolveReducer,
    rectOpening: rectOpeningReducer,
    offsetZoneMove: offsetZoneMoveReducer,
    baseMapTraces: baseMapTracesReducer,
    popperImages: popperImagesReducer,
    orthophotos: orthophotosReducer,
    reconstruction3d: reconstruction3dReducer,
    panelDrawing: panelDrawingReducer,
    photos: photosReducer,
    comments: commentsReducer,
    elevation: elevationReducer,
    mesh: meshReducer,
    pov: povReducer,
    urlParams: urlParamsReducer,
    notesApp: notesAppReducer,
    assistantRelay: assistantRelayReducer,
    aiSessions: aiSessionsReducer,
    scopeVisibility: scopeVisibilityReducer,
    baseMapsGrid: baseMapsGridReducer,
    pdfEditor: pdfEditorReducer,
    commandsToolbar: commandsToolbarReducer,
    editorGrid: editorGridReducer,
    scaleFigure: scaleFigureReducer,
    referencePoints: referencePointsReducer,
    anchorNetworks: anchorNetworksReducer,
    valueMaps: valueMapsReducer,
    duplicatesDetection: duplicatesDetectionReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }).concat(
      syncedVersionPersistMiddleware,
      scopeVisibilityPersistMiddleware,
      syncTabsMiddleware
    ),
});

initSyncTabsListener(store);
startTabsRegistry(() => store);

export default store;
