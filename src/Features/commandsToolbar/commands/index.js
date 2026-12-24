import { TOOLBAR_LAYOUTS } from "../constants/toolbarLayout";
import createAnnotationTemplateCommand from "./createAnnotationTemplate/createAnnotationTemplateCommand";
import createBusinessObjectCommand from "./createBusinessObject/createBusinessObjectCommand";
import { COMMAND_TAGS } from "../constants/commandTags";

import drawPencilCommand from "./drawPencil/drawPencilCommand";
import drawPolylineCommand from "./drawPolyline/drawPolylineCommand";
import drawPolygonCommand from "./drawPolygon/drawPolygonCommand";
import drawRectangleCommand from "./drawRectangle/drawRectangleCommand";
import drawDiscCommand from "./drawDisc/drawDiscCommand";
import drawMarkerCommand from "./drawMarker/drawMarkerCommand";
import drawPointCommand from "./drawPoint/drawPointCommand";
import drawLabelCommand from "./drawLabel/drawLabelCommand";
import drawFreeTextCommand from "./drawFreeText/drawFreeTextCommand";
import drawTableCommand from "./drawTable/drawTableCommand";
import createNomenclatureCommand from "./createNomenclature/createNomenclatureCommand";
import addNomenclatureItemCommand from "./addNomenclatureItem/addNomenclatureItemCommand";
import toggleNomenclaturesCommand from "./toggleNomenclatures/toggleNomenclaturesCommand";
import drawDetailCommand from "./drawDetail/drawDetailCommand";
import drawImageCommand from "./drawImage/drawImageCommand";
import drawCoteCommand from "./drawCote/drawCoteCommand";
import drawRulerCommand from "./drawRuler/drawRulerCommand";
import cutCommand from "./cut/cutCommand";
import revolutionAxisCommand from "./revolutionAxis/revolutionAxisCommand";
import placeRevolutionAxisCommand from "./placeRevolutionAxis/placeRevolutionAxisCommand";
import splitLineCommand from "./splitLine/splitLineCommand";
import splitPolylineClickCommand from "./splitPolylineClick/splitPolylineClickCommand";
import isolateSegmentCommand from "./isolateSegment/isolateSegmentCommand";
import surfaceCutCommand from "./surfaceCut/surfaceCutCommand";
import joinAnnotationsCommand from "./joinAnnotations/joinAnnotationsCommand";
import faceCutCommand from "./faceCut/faceCutCommand";
import cutByAnnotationCommand from "./cutByAnnotation/cutByAnnotationCommand";
import intersectCommand from "./intersect/intersectCommand";
import isolateFaceCommand from "./isolateFace/isolateFaceCommand";
import mergeFacesCommand from "./mergeFaces/mergeFacesCommand";
import extrudeCommand from "./extrude/extrudeCommand";
import extrudeAlongLineCommand from "./extrudeAlongLine/extrudeAlongLineCommand";
import revolveCommand from "./revolve/revolveCommand";
import rectOpeningCommand from "./rectOpening/rectOpeningCommand";
import offsetCommand from "./offset/offsetCommand";
import moveAnnotationCommand from "./moveAnnotation/moveAnnotationCommand";
import rotateAnnotationCommand from "./rotateAnnotation/rotateAnnotationCommand";
import wrapperModeCommand from "./wrapperMode/wrapperModeCommand";
import changeStyleCommand from "./changeStyle/changeStyleCommand";
import annotationToTemplateCommand from "./annotationToTemplate/annotationToTemplateCommand";
import hideAnnotationCommand from "./hideAnnotation/hideAnnotationCommand";
import cloneCommand from "./clone/cloneCommand";
import mergeCommand from "./merge/mergeCommand";
import alignAnnotationsCommands from "./alignAnnotations/alignAnnotationsCommands";
import addIntersectionPointsCommand from "./addIntersectionPoints/addIntersectionPointsCommand";
import drawBboxOutlineCommand from "./drawBboxOutline/drawBboxOutlineCommand";
import dilateCommand from "./dilate/dilateCommand";
import splitInSegmentsCommand from "./splitInSegments/splitInSegmentsCommand";
import explodeComponentCommand from "./explodeComponent/explodeComponentCommand";
import settingOutCommand from "./settingOut/settingOutCommand";
import convertCommand from "./convert/convertCommand";
import reentrantAnglesCommand from "./reentrantAngles/reentrantAnglesCommand";
import detectDuplicatesCommand from "./detectDuplicates/detectDuplicatesCommand";
import toggleStripTypeCommand from "./toggleStripType/toggleStripTypeCommand";
import toggleCloseLineCommand from "./toggleCloseLine/toggleCloseLineCommand";
import toggleCommentsBarCommand from "./toggleCommentsBar/toggleCommentsBarCommand";
import flipStripCommand from "./flipStrip/flipStripCommand";
import anchorCommand from "./anchor/anchorCommand";
import detectSimilarStripsCommand from "./detectSimilarStrips/detectSimilarStripsCommand";
import cleanCommand from "./clean/cleanCommand";
import repairCommand from "./repair/repairCommand";
import simplifyCommand from "./simplify/simplifyCommand";
import arcifyCommand from "./arcify/arcifyCommand";
import hollowOutCommand from "./hollowOut/hollowOutCommand";
import subtractCommand from "./subtract/subtractCommand";
import subtractFromCommand from "./subtractFrom/subtractFromCommand";
import addGuideLineCommand from "./addGuideLine/addGuideLineCommand";
import addSlopeCommand from "./addSlope/addSlopeCommand";
import autoSlopeCommand from "./autoSlope/autoSlopeCommand";
import addIsoHeightLineCommand from "./addIsoHeightLine/addIsoHeightLineCommand";
import addInnerLineCommand from "./addInnerLine/addInnerLineCommand";
// « Ajouter un profil » (ADD_PROFILE_LINE) is retired from the toolbar: its
// folder (commands/addProfileLine) is kept, unregistered. To bring it back,
// restore this import, its entry in COMMANDS and its toolbarLayout entry.
// import addProfileLineCommand from "./addProfileLine/addProfileLineCommand";
import addLayoutLineCommand from "./addLayoutLine/addLayoutLineCommand";
import vectoriseCommand from "./vectorise/vectoriseCommand";
import contoursCommand from "./contours/contoursCommand";
import closeEnvelopeCommand from "./closeEnvelope/closeEnvelopeCommand";
import closeWallFootprintCommand from "./closeWallFootprint/closeWallFootprintCommand";
import autoWallsCommand from "./autoWalls/autoWallsCommand";
import slopeWallsCommand from "./slopeWalls/slopeWallsCommand";
import assignBusinessObjectCommand from "./assignBusinessObject/assignBusinessObjectCommand";
import addAnnotationGroupCommand from "./addAnnotationGroup/addAnnotationGroupCommand";
import manageAnnotationGroupsCommand from "./manageAnnotationGroups/manageAnnotationGroupsCommand";
import toggleSegmentCotesCommand from "./toggleSegmentCotes/toggleSegmentCotesCommand";
import toggleSegmentDragCommand from "./toggleSegmentDrag/toggleSegmentDragCommand";
import toggleAnglesLockedCommand from "./toggleAnglesLocked/toggleAnglesLockedCommand";
import moveBaseMapCommand from "./moveBaseMap/moveBaseMapCommand";
import moveBaseMapNormalCommand from "./moveBaseMapNormal/moveBaseMapNormalCommand";
import rotateBaseMapCommand from "./rotateBaseMap/rotateBaseMapCommand";
import createBlankBaseMapCommand from "./createBlankBaseMap/createBlankBaseMapCommand";
import favoriteBaseMapCommand from "./favoriteBaseMap/favoriteBaseMapCommand";
import placeAxesCommand from "./placeAxes/placeAxesCommand";
import toggleAxesCommand from "./toggleAxes/toggleAxesCommand";
import toggleGridCommand from "./toggleGrid/toggleGridCommand";
import compareBaseMapsVerticalCommand from "./compareBaseMapsVertical/compareBaseMapsVerticalCommand";
import compareBaseMapsHorizontalCommand from "./compareBaseMapsHorizontal/compareBaseMapsHorizontalCommand";
import toggleScaleFigureCommand from "./toggleScaleFigure/toggleScaleFigureCommand";
import toggleElevationViewCommand from "./toggleElevationView/toggleElevationViewCommand";
import placeReferencePointCommand from "./placeReferencePoint/placeReferencePointCommand";
import setBaseMapPointHeightCommand from "./setBaseMapPointHeight/setBaseMapPointHeightCommand";
import toggleReferencePointsCommand from "./toggleReferencePoints/toggleReferencePointsCommand";
import resetAxesCommand from "./resetAxes/resetAxesCommand";
import geolocateAxesCommand from "./geolocateAxes/geolocateAxesCommand";
import blockLocalFrameCommand from "./blockLocalFrame/blockLocalFrameCommand";
import drawCutLineCommand from "./drawCutLine/drawCutLineCommand";
import drawCutSegmentCommand from "./drawCutSegment/drawCutSegmentCommand";
import drawCutPlaneCommand from "./drawCutPlane/drawCutPlaneCommand";
import drawCutAngleCommand from "./drawCutAngle/drawCutAngleCommand";
import drawSectionLineCommand from "./drawSectionLine/drawSectionLineCommand";
import locateSectionLineCommand from "./locateSectionLine/locateSectionLineCommand";
import toggleSectionLinesCommand from "./toggleSectionLines/toggleSectionLinesCommand";
import drawOffsetZoneCommand from "./drawOffsetZone/drawOffsetZoneCommand";
import toggleOffsetZonesCommand from "./toggleOffsetZones/toggleOffsetZonesCommand";
import drawAnchorNetworkCommand from "./drawAnchorNetwork/drawAnchorNetworkCommand";
import manageAnchorNetworksCommand from "./manageAnchorNetworks/manageAnchorNetworksCommand";
import toggleAnchorNetworksCommand from "./toggleAnchorNetworks/toggleAnchorNetworksCommand";
import drawLevelPlaneCommand from "./drawLevelPlane/drawLevelPlaneCommand";
import manageLevelPlanesCommand from "./manageLevelPlanes/manageLevelPlanesCommand";
import toggleLevelPlanesCommand from "./toggleLevelPlanes/toggleLevelPlanesCommand";
import createSectionBaseMapCommand from "./createSectionBaseMap/createSectionBaseMapCommand";
import cutLinesPromptIaCommand from "./cutLinesPromptIa/cutLinesPromptIaCommand";
import autoDetectionCommand from "./autoDetection/autoDetectionCommand";
import autoLineCommand from "./autoLine/autoLineCommand";
import autoOutlineCommand from "./autoOutline/autoOutlineCommand";
import addMeshCommand from "./addMesh/addMeshCommand";
import createMeshesCommand from "./createMeshes/createMeshesCommand";
import deleteAllMeshesCommand from "./deleteAllMeshes/deleteAllMeshesCommand";
import mergeAdjacentMeshesCommand from "./mergeAdjacentMeshes/mergeAdjacentMeshesCommand";
import numberMeshesCommand from "./numberMeshes/numberMeshesCommand";

// ---------------------------------------------------------------------------
// Registry of the commands of the unified toolbar — one folder per command
// under commands/<name>/:
//   <name>Command.js   { key, usesSelection, label, Icon, editors?, hotkey?,
//                        variants?, getActiveVariant?, getState(ctx), run?,
//                        Button?, isOffered? }
//   Button<Name>.jsx   only when the command owns a popup / needs hooks
// Contract:
// - getState(ctx) → { enabled, reason?, active? } is PURE (no hook): the
//   toolbar, the group menus and the hotkey listener share it;
// - a command with a `hotkey` has a pure `run(ctx, deps, variantKey?)` (the
//   listener calls it outside React); a popup-owning command exposes `Button`
//   ({ command, ctx, deps, state, hotkeyLabel }) and never returns null;
// - `usesSelection` (boolean, REQUIRED, written in every command file — grep
//   `usesSelection:`): true when the command acts on the selected annotations
//   or reads them (pivot, seed, carried set…). With « Masquer les commandes
//   désactivées » on, the toolbar only shows these commands while at least
//   one annotation is selected (utils/isCommandShown);
// - `keepOnSelection` (optional boolean): a `usesSelection: false` command
//   the toolbar still shows on a selection (« Grille », a snap target of the
//   edits of the selected annotation) — no selection badge;
// - `tags` (optional array, constants/commandTags): `"DRAWING_COMMAND"` on
//   every command that creates / edits / displays annotations (grep
//   `"DRAWING_COMMAND"`) — left out while the scope has no base map
//   (ctx.hasNoBaseMap, utils/getCommandState). A new annotation command
//   MUST carry it;
// - `isOffered(appConfig)` (optional): false when the organisation's
//   configuration does not provide what the command needs — the command is
//   then left out everywhere (toolbar, menus, dialog), never just disabled;
// - registry order = hotkey resolution order (first enabled match wins).
// ---------------------------------------------------------------------------
export const COMMANDS = [
  // « Nouveau gabarit » — next to the templates popper toggle
  createAnnotationTemplateCommand,
  createBusinessObjectCommand,
  // « Crayon » (hotkey D), then « Dessin » — one command per templateless
  // annotation type
  drawPencilCommand,
  drawPolylineCommand,
  drawPolygonCommand,
  drawRectangleCommand,
  drawDiscCommand,
  drawMarkerCommand,
  drawPointCommand,
  drawLabelCommand,
  drawFreeTextCommand,
  drawTableCommand,
  // nomenclatures (2D — Features/annotationNomenclatures)
  createNomenclatureCommand,
  addNomenclatureItemCommand,
  toggleNomenclaturesCommand,
  drawDetailCommand,
  drawImageCommand,
  drawCoteCommand,
  drawRulerCommand,
  cutCommand,
  revolutionAxisCommand,
  placeRevolutionAxisCommand,
  splitLineCommand,
  splitPolylineClickCommand,
  isolateSegmentCommand,
  surfaceCutCommand,
  joinAnnotationsCommand,
  faceCutCommand,
  cutByAnnotationCommand,
  intersectCommand,
  isolateFaceCommand,
  mergeFacesCommand,
  extrudeCommand,
  extrudeAlongLineCommand,
  revolveCommand,
  rectOpeningCommand,
  offsetCommand,
  moveAnnotationCommand,
  rotateAnnotationCommand,
  // selection
  wrapperModeCommand,
  changeStyleCommand,
  annotationToTemplateCommand,
  cloneCommand,
  mergeCommand,
  ...alignAnnotationsCommands,
  addIntersectionPointsCommand,
  drawBboxOutlineCommand,
  dilateCommand,
  splitInSegmentsCommand,
  explodeComponentCommand,
  settingOutCommand,
  convertCommand,
  reentrantAnglesCommand,
  detectDuplicatesCommand,
  toggleStripTypeCommand,
  toggleCloseLineCommand,
  flipStripCommand,
  anchorCommand,
  detectSimilarStripsCommand,
  autoLineCommand,
  autoOutlineCommand,
  cleanCommand,
  repairCommand,
  simplifyCommand,
  arcifyCommand,
  hollowOutCommand,
  subtractCommand,
  subtractFromCommand,
  addGuideLineCommand,
  addSlopeCommand,
  autoSlopeCommand,
  addIsoHeightLineCommand,
  addInnerLineCommand,
  addLayoutLineCommand,
  vectoriseCommand,
  contoursCommand,
  closeEnvelopeCommand,
  closeWallFootprintCommand,
  autoWallsCommand,
  slopeWallsCommand,
  assignBusinessObjectCommand,
  // annotation groups of the scope (Features/annotationGroups)
  addAnnotationGroupCommand,
  manageAnnotationGroupsCommand,
  // view: session hide of annotations / mesh faces (2D + 3D)
  hideAnnotationCommand,
  // 2D view toggles
  toggleSegmentCotesCommand,
  toggleSegmentDragCommand,
  toggleAnglesLockedCommand,
  // base map placement (3D)
  moveBaseMapCommand,
  moveBaseMapNormalCommand,
  rotateBaseMapCommand,
  createBlankBaseMapCommand,
  // base map favorites (2D + 3D)
  favoriteBaseMapCommand,
  // base maps comparison slider (2D, Dessin module)
  compareBaseMapsVerticalCommand,
  compareBaseMapsHorizontalCommand,
  // user frame (3D)
  placeAxesCommand,
  toggleAxesCommand,
  toggleGridCommand,
  toggleScaleFigureCommand,
  toggleElevationViewCommand,
  toggleReferencePointsCommand,
  placeReferencePointCommand,
  setBaseMapPointHeightCommand,
  resetAxesCommand,
  geolocateAxesCommand,
  blockLocalFrameCommand,
  // cut lines (3D, Maillage module)
  drawCutLineCommand,
  drawCutSegmentCommand,
  drawCutPlaneCommand,
  drawCutAngleCommand,
  cutLinesPromptIaCommand,
  drawSectionLineCommand,
  locateSectionLineCommand,
  toggleSectionLinesCommand,
  drawOffsetZoneCommand,
  toggleOffsetZonesCommand,
  // anchor networks (2D)
  toggleAnchorNetworksCommand,
  drawAnchorNetworkCommand,
  manageAnchorNetworksCommand,
  drawLevelPlaneCommand,
  manageLevelPlanesCommand,
  toggleLevelPlanesCommand,
  createSectionBaseMapCommand,
  // mailles (3D, Maillage module)
  addMeshCommand,
  createMeshesCommand,
  mergeAdjacentMeshesCommand,
  numberMeshesCommand,
  deleteAllMeshesCommand,
  // AI session on the selected listing (Dessin module)
  autoDetectionCommand,
  // infos (Features/comments)
  toggleCommentsBarCommand,
];

export const COMMANDS_BY_KEY = Object.fromEntries(
  COMMANDS.map((command) => [command.key, command])
);

// dev assertions — unique keys, hotkey ⇒ run, usesSelection tagged, layout
// covers every command once
if (import.meta.env.DEV) {
  const keys = COMMANDS.map((c) => c.key);
  const duplicates = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (duplicates.length) {
    console.error("[commandsToolbar] duplicate command keys", duplicates);
  }
  COMMANDS.forEach((c) => {
    if (c.hotkey && typeof c.run !== "function") {
      console.error(
        `[commandsToolbar] ${c.key} declares a hotkey but no pure run()`
      );
    }
    if (typeof c.usesSelection !== "boolean") {
      console.error(
        `[commandsToolbar] ${c.key} has no usesSelection tag (true / false)`
      );
    }
    const unknownTags = (c.tags ?? []).filter((t) => !COMMAND_TAGS.includes(t));
    if (unknownTags.length) {
      console.error(`[commandsToolbar] ${c.key} has unknown tags`, unknownTags);
    }
    if (typeof c.getState !== "function") {
      console.error(`[commandsToolbar] ${c.key} has no getState()`);
    }
  });
  const everywhere = new Set();
  Object.entries(TOOLBAR_LAYOUTS).forEach(([name, layout]) => {
    const laidOut = [];
    layout.forEach((entry) => {
      if (typeof entry === "string") laidOut.push(entry);
      else if (entry?.type === "group") laidOut.push(...entry.commandKeys);
    });
    laidOut.forEach((k) => everywhere.add(k));
    const unknown = laidOut.filter((k) => !COMMANDS_BY_KEY[k]);
    const repeated = laidOut.filter((k, i) => laidOut.indexOf(k) !== i);
    if (unknown.length)
      console.error(
        `[commandsToolbar] layout ${name}: unknown commands`,
        unknown
      );
    if (repeated.length)
      console.error(
        `[commandsToolbar] layout ${name}: commands laid out twice`,
        repeated
      );
  });
  const missing = keys.filter((k) => !everywhere.has(k));
  if (missing.length)
    console.error(
      "[commandsToolbar] commands missing from every layout",
      missing
    );
}
