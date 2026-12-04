// Persisted display preference of the reference points (« Points de
// repère »): a device preference, like the editor grid.
const STORAGE_KEY = "referencePoints";

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
    return {};
  } catch {
    return {};
  }
}

export function loadReferencePointsSettings() {
  const store = readStore();
  // Shown by default: a point that was just placed must not vanish at the
  // next load.
  return { visible: store.visible !== false };
}

export function saveReferencePointsSettings(settings) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readStore(), ...settings })
    );
  } catch {
    // ignore quota / serialization errors
  }
}
