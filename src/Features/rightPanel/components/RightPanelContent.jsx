import PanelShower from "Features/shower/components/PanelShower";
import PanelEditorExport from "Features/editorExport/components/PanelEditorExport";
import PanelEditEntity from "Features/entities/components/PanelEditEntity";
import PanelNodeFormat from "Features/mapEditor/components/PanelNodeFormat";
import PanelSelection from "Features/selection/components/PanelSelection";
import PanelEntityZones from "Features/relsZoneEntity/components/PanelEntityZones";
import PanelPdfReport from "Features/pdfReport/components/PanelPdfReport.jsx";
import PanelOpencv from "Features/opencv/components/PanelOpencv.jsx";
import PanelTools from "Features/tools/components/PanelTools";
import PanelMasterProjectPictures from "Features/masterProjectPictures/components/PanelMasterProjectPictures";
import PanelChat from "Features/chat/components/PanelChat";
import PanelSelectionProperties from "Features/selection/components/PanelSelectionProperties";
import PanelAdminEntityModel from "Features/entityModels/components/PanelAdminEntityModel";
import PanelAdminListing from "Features/adminEditor/components/PanelAdminListing";
import PanelAdminEntity from "Features/adminEditor/components/PanelAdminEntity";
import PanelAnnotationsAuto from "Features/annotationsAuto/components/PanelAnnotationsAuto";
import PanelPrint from "Features/print/components/PanelPrint";
import PanelCaptureTool from "Features/mapEditor/components/PanelCaptureTool";
import PanelElevation from "Features/elevation/components/PanelElevation";
import PanelImportAnnotations from "Features/importAnnotations/components/PanelImportAnnotations";
import PanelObjectsLibrary from "Features/objectsLibrary/components/PanelObjectsLibrary";
import PanelLocalLlm from "Features/localLlm/components/PanelLocalLlm";
import PanelAssistantRelay from "Features/assistantRelay/components/PanelAssistantRelay";
import PanelEditorSettings from "Features/settings/components/PanelEditorSettings";
import Scan3dPanelHost from "Features/localScans/components/Scan3dPanelHost";
import PanelResources from "Features/resources/components/PanelResources";
import PanelBaseMapTransforms from "Features/baseMapTransforms/components/PanelBaseMapTransforms";
import PanelOrthophotos from "Features/orthophotos/components/PanelOrthophotos";
import PanelReconstruction3d from "Features/reconstruction3d/components/PanelReconstruction3d";
import PanelNotesAppSync from "Features/notesApp/components/PanelNotesAppSync";
import PanelTutorial from "Features/tutorial/components/PanelTutorial";
import PanelAi from "Features/aiSessions/components/PanelAi";
import PanelPromptIaScope from "Features/promptIaScope/components/PanelPromptIaScope";

import PanelPluginTool from "Features/plugins/components/PanelPluginTool";
import { isPluginToolKey } from "Features/plugins/utils/pluginKeys";

// Body of the tool whose key is given: the panel shown in the right drawer on
// a desktop (RightPanelContainer) and in the tools sheet on a phone
// (LayoutMobile).
export default function RightPanelContent({ selectedKey }) {
  // render

  return (
    <>
      {selectedKey === "SHOWER" && <PanelShower />}
      {selectedKey === "EDITOR_EXPORT" && <PanelEditorExport />}
      {/* EXPORT merged into PRINT panel */}
      {/* {selectedKey === "ANNOTATION_FORMAT" && <PanelAnnotationFormat />} */}
      {selectedKey === "NODE_FORMAT" && <PanelNodeFormat />}
      {selectedKey === "ENTITY" && <PanelEditEntity showCloseButton={false} />}
      {selectedKey === "SELECTION" && <PanelSelection />}
      {selectedKey === "SELECTION_PROPERTIES" && <PanelSelectionProperties />}
      {selectedKey === "ENTITY_ZONES" && <PanelEntityZones />}
      {selectedKey === "PDF_REPORT" && <PanelPdfReport />}
      {selectedKey === "OPENCV" && <PanelOpencv />}
      {selectedKey === "MASTER_PROJECT_PICTURES" && (
        <PanelMasterProjectPictures />
      )}
      {selectedKey === "TOOLS" && <PanelTools />}
      {selectedKey === "TUTORIAL" && <PanelTutorial />}
      {selectedKey === "CHAT" && <PanelChat />}
      {selectedKey === "ADMIN_MODEL" && <PanelAdminEntityModel />}
      {selectedKey === "ADMIN_LISTING" && <PanelAdminListing />}
      {selectedKey === "ADMIN_ENTITY" && <PanelAdminEntity />}
      {selectedKey === "ANNOTATIONS_AUTO" && <PanelAnnotationsAuto />}
      {selectedKey === "PRINT" && <PanelPrint />}
      {selectedKey === "CAPTURE" && <PanelCaptureTool />}
      {selectedKey === "ELEVATION" && <PanelElevation />}
      {selectedKey === "IMPORT_ANNOTATIONS" && <PanelImportAnnotations />}
      {selectedKey === "SCAN_3D" && <Scan3dPanelHost />}
      {selectedKey === "RESOURCES" && <PanelResources />}
      {selectedKey === "OBJECTS_LIBRARY" && <PanelObjectsLibrary />}
      {selectedKey === "LOCAL_LLM" && <PanelLocalLlm />}
      {selectedKey === "SETTINGS" && <PanelEditorSettings />}
      {selectedKey === "BASE_MAP_TRANSFORMS" && <PanelBaseMapTransforms />}
      {selectedKey === "ORTHOPHOTOS" && <PanelOrthophotos />}
      {selectedKey === "RECONSTRUCTION_3D" && <PanelReconstruction3d />}
      {selectedKey === "NOTES_APP_SYNC" && <PanelNotesAppSync />}
      {selectedKey === "ASSISTANT_RELAY" && <PanelAssistantRelay />}
      {selectedKey === "PROMPT_IA_SCOPE" && <PanelPromptIaScope />}
      {selectedKey === "IA" && <PanelAi />}
      {isPluginToolKey(selectedKey) && (
        <PanelPluginTool toolKey={selectedKey} />
      )}
    </>
  );
}
