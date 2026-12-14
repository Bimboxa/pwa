import { useSelector } from "react-redux";
import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

import { isValidGeolocation } from "../utils/worldGeolocation";

// Geolocation of the world frame of the selected project
// (project.geolocation = { lat, lng, northYawDeg }, see
// utils/worldGeolocation.js). `value` is null when the project is not
// geolocated, `loading` is true until the first read.
export default function useProjectGeolocation() {
  const projectId = useSelector((s) => s.projects.selectedProjectId);

  const value = useLiveQuery(async () => {
    if (!projectId) return null;
    const project = await db.projects.get(projectId);
    return isValidGeolocation(project?.geolocation)
      ? project.geolocation
      : null;
  }, [projectId]);

  return { value: value ?? null, loading: value === undefined, projectId };
}
