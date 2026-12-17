import { useEffect, useState } from "react";

import { loadVectorPack } from "../services/vectorPackStore";
import { getBaseMapVectorPackFileName } from "../utils/vectorImportSource";

// Decoded vector pack of a base map (services/vectorPackStore), null while
// it loads, when the base map has none or when `enabled` is false.
export default function useBaseMapVectorPack(baseMap, { enabled = true } = {}) {
  // data

  const fileName = enabled ? getBaseMapVectorPackFileName(baseMap) : null;

  // state

  const [loaded, setLoaded] = useState(null); // { fileName, pack }

  // effects

  useEffect(() => {
    if (!fileName) return undefined;
    let cancelled = false;
    loadVectorPack(fileName).then((pack) => {
      if (!cancelled) setLoaded({ fileName, pack });
    });
    return () => {
      cancelled = true;
    };
  }, [fileName]);

  return loaded?.fileName === fileName ? loaded.pack : null;
}
