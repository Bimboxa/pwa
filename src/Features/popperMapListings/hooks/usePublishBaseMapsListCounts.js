import { useEffect } from "react";

import { useDispatch } from "react-redux";

import { setBaseMapsListCountByBaseMapId } from "../popperMapListingsSlice";

// Publishes the annotation counts a host hands to its base maps list
// (SectionBaseMapsList, `countByBaseMapIdOverride` — null when the list
// shows the whole count per base map) so the surfaces living outside that
// host show the very same numbers: the edit toolbar of the selected base map
// (ToolbarEditBaseMap) repeats the count pill of the row.
// `counts` must be memoized by the caller (one dispatch per new object).
export default function usePublishBaseMapsListCounts(counts) {
  const dispatch = useDispatch();

  useEffect(() => {
    dispatch(setBaseMapsListCountByBaseMapId(counts ?? null));
  }, [counts, dispatch]);
}
