import db from "App/db/db";

import { isValidGeolocation } from "../utils/worldGeolocation";

// Writes (or clears, with null) the geolocation of the world frame of a
// project: { lat, lng, northYawDeg }.
export default async function setProjectGeolocationService(
  projectId,
  geolocation
) {
  if (!projectId) return;
  const value = isValidGeolocation(geolocation)
    ? {
        lat: geolocation.lat,
        lng: geolocation.lng,
        northYawDeg: geolocation.northYawDeg,
      }
    : null;
  await db.projects.update(projectId, { geolocation: value });
}
