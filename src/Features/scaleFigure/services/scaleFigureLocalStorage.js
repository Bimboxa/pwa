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
    // Shown by default: only an explicit `false` hides the section view.
    sectionViewVisible: store.sectionViewVisible !== false,
    positionByScopeId,
  };
}

// Place and size of the section view popper, as the user left it:
// { position: {x, y} | null, size: {width, height} | null }.
function readSectionViewLayout(stored) {
  const position = stored?.position;
  const size = stored?.size;
  return {
    position:
      Number.isFinite(position?.x) && Number.isFinite(position?.y)
        ? { x: position.x, y: position.y }
        : null,
    size:
      Number.isFinite(size?.width) && Number.isFinite(size?.height)
        ? { width: size.width, height: size.height }
        : null,
  };
}

// Kept in memory too: the popper is unmounted each time the figure is
// switched off, and the storage write is debounced (it follows the drag).
let sectionViewLayout = null;
let sectionViewLayoutTimer = null;

export function getScaleFigureSectionViewLayout() {
  if (!sectionViewLayout) {
    sectionViewLayout = readSectionViewLayout(readStore().sectionViewLayout);
  }
  return sectionViewLayout;
}

export function setScaleFigureSectionViewLayout(layout) {
  sectionViewLayout = readSectionViewLayout(layout);
  clearTimeout(sectionViewLayoutTimer);
  sectionViewLayoutTimer = setTimeout(() => {
    saveScaleFigureSettings({ sectionViewLayout });
  }, 300);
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
