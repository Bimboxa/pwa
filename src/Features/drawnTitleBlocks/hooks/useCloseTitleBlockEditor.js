import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";

import { setSelectedProjectId } from "Features/projects/projectsSlice";
import { setSelectedScopeId } from "Features/scopes/scopesSlice";

import deleteProjectLocalDataService from "Features/projects/services/deleteProjectLocalDataService";

// Leaves the temporary editing project of a drawn title block: the selection
// is reset first (same order as the dashboard delete), the project and all
// its rows are removed, and the app goes back to the dashboard.
export default function useCloseTitleBlockEditor() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  return async function closeTitleBlockEditor(projectId) {
    if (!projectId) return;
    dispatch(setSelectedScopeId(null));
    dispatch(setSelectedProjectId(null));
    navigate("/dashboard");
    await deleteProjectLocalDataService(projectId);
  };
}
