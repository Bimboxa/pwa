import { useSelector } from "react-redux";

// True while an AI session of this device runs on the pair
// (given base map, selected listing). Returns a boolean straight from the
// selector so consumers only re-render when the answer flips.
export default function useIsAiSessionRunningOnBaseMap(baseMapId) {
  return useSelector((s) => {
    const listingId = s.listings.selectedListingId;
    if (!baseMapId || !listingId) return false;
    return Object.values(s.aiSessions.runnersByChatSessionId).some(
      (r) => r.running && r.baseMapId === baseMapId && r.listingId === listingId
    );
  });
}
