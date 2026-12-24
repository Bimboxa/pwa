import { useSelector } from "react-redux";

import useBaseMaps from "./useBaseMaps";

// True while the selected scope has no base map at all (none visible in the
// scope — the folders hidden for the scope do not count). Same test as
// MapNoBaseMapHint / ThreedBaseMapFileDrop and as `ctx.hasNoBaseMap` of the
// commands toolbar. False while the query loads, so nothing flashes on scope
// open.
export default function useHasNoBaseMap() {
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { value: baseMaps } = useBaseMaps();

  return Boolean(scopeId) && Array.isArray(baseMaps) && baseMaps.length === 0;
}
