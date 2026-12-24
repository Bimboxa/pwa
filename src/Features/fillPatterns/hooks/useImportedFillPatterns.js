import { useSyncExternalStore } from "react";

import {
  getImportedFillPatterns,
  subscribeToImportedFillPatterns,
} from "../services/fillPatternsLibrary";

// Patterns imported on this device (see fillPatternsLibrary).
export default function useImportedFillPatterns() {
  return useSyncExternalStore(
    subscribeToImportedFillPatterns,
    getImportedFillPatterns
  );
}
