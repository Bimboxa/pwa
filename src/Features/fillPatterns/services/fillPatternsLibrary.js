import sanitizeFillPattern from "../utils/sanitizeFillPattern";
import { MAX_IMPORTED_PATTERNS } from "../constants/fillPatternConstants";

// Patterns imported by the user (.pat files), kept on the device. Only a
// picking list: a chosen pattern is copied onto the template / annotation, so
// nothing rendered ever depends on this storage.
const STORAGE_KEY = "krto.fillPatterns.v1";
const CHANGE_EVENT = "krto:fillPatternsChange";

let cache = null;

function read() {
  if (cache) return cache;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    cache = (Array.isArray(stored) ? stored : [])
      .map(sanitizeFillPattern)
      .filter(Boolean);
  } catch {
    cache = [];
  }
  return cache;
}

function write(patterns) {
  cache = patterns.slice(0, MAX_IMPORTED_PATTERNS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch (e) {
    console.warn("[fillPatternsLibrary] not saved", e);
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function getImportedFillPatterns() {
  return read();
}

// Adds patterns; one with an existing key replaces it. Returns the count.
export function addImportedFillPatterns(patterns) {
  const incoming = (patterns ?? []).map(sanitizeFillPattern).filter(Boolean);
  if (!incoming.length) return 0;
  const keys = new Set(incoming.map((pattern) => pattern.key));
  write([...read().filter((pattern) => !keys.has(pattern.key)), ...incoming]);
  return incoming.length;
}

export function removeImportedFillPattern(key) {
  write(read().filter((pattern) => pattern.key !== key));
}

export function subscribeToImportedFillPatterns(callback) {
  // Another tab wrote the list: drop the cache before notifying.
  const handleStorage = (event) => {
    if (event.key !== STORAGE_KEY) return;
    cache = null;
    callback();
  };
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}
