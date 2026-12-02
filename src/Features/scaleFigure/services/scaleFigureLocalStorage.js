// Persisted settings of the 3D scale figure (« Personnage » command): a
// device preference, like the editor grid.
const STORAGE_KEY = "scaleFigure";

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

function isPosition(value) {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => Number.isFinite(n))
  );
}

export function loadScaleFigureSettings() {
  const store = readStore();
  const positionByScopeId = {};
  const stored = store.positionByScopeId;
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    for (const [scopeId, position] of Object.entries(stored)) {
      if (isPosition(position)) positionByScopeId[scopeId] = position;
    }
  }
  return {
    enabled: Boolean(store.enabled),
    figureKey: typeof store.figureKey === "string" ? store.figureKey : null,
    positionByScopeId,
  };
}

export function saveScaleFigureSettings(settings) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readStore(), ...settings })
    );
  } catch {
    // ignore quota / serialization errors
  }
}
