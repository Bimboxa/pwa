import { useSelector } from "react-redux";

import { selectDisabledBaseMapListingIds } from "Features/scopes/selectors/selectDisabledBaseMapListingIds";

import useBaseMap from "Features/baseMaps/hooks/useBaseMap";

export default function useMainBaseMap() {
  const id = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const disabledListingIds = useSelector(selectDisabledBaseMapListingIds);

  const mainBaseMap = useBaseMap({ id });

  // A folder hidden in the selected scope does not exist for it: a stale
  // selection pointing at one of its base maps resolves to no main base map
  // (useAutoSelectEnabledBaseMapOnScopeOpen then fixes the stored id).
  if (
    mainBaseMap?.listingId &&
    disabledListingIds.includes(mainBaseMap.listingId)
  )
    return null;

  return mainBaseMap;
}
