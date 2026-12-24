import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";

import { setOpenAppConfig } from "Features/appConfig/appConfigSlice";
import { setSelectedProjectId } from "Features/projects/projectsSlice";
import { setSelectedScopeId } from "Features/scopes/scopesSlice";
import { setLandOnDrawScopeId } from "Features/viewers/viewersSlice";
import { setSelectedMainBaseMapId } from "Features/mapEditor/mapEditorSlice";
import { setSelectedMenuItemKey } from "Features/rightPanel/rightPanelSlice";
import { triggerBaseMapsUpdate } from "Features/baseMaps/baseMapsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerListingsUpdate } from "Features/listings/listingsSlice";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useUserEmail from "Features/auth/hooks/useUserEmail";

import createTitleBlockEditorProjectService from "../services/createTitleBlockEditorProjectService";

// Opens a drawn title block in its temporary editing project: the project is
// created (see createTitleBlockEditorProjectService), selected, and the app
// lands on the 2D Dessin editor with the Export tool open (« Cartouche »
// section, where the title block is saved back).
export default function useOpenTitleBlockEditor() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const appConfig = useAppConfig();
  const { value: createdBy } = useUserEmail();

  return async function openTitleBlockEditor(titleBlock) {
    const result = await createTitleBlockEditorProjectService({
      titleBlock,
      appConfig,
      createdBy,
    });
    if (!result) return null;

    dispatch(triggerEntitiesTableUpdate("baseMaps"));
    dispatch(triggerBaseMapsUpdate());
    dispatch(triggerListingsUpdate());
    dispatch(triggerAnnotationsUpdate());

    dispatch(setLandOnDrawScopeId(result.scopeId));
    dispatch(setSelectedScopeId(result.scopeId));
    dispatch(setSelectedProjectId(result.projectId));
    dispatch(setSelectedMainBaseMapId(result.baseMapId));
    dispatch(setSelectedMenuItemKey("PRINT"));
    dispatch(setOpenAppConfig(false));
    navigate("/");

    return result;
  };
}
