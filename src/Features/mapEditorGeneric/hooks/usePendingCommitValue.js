import { useCallback, useEffect, useSyncExternalStore } from "react";

// Bridges the gap between a drag commit and the live query reading it back.
//
// A node that drags one of its own stored values (a cote's `extensionOffset`,
// a label offset…) renders a local drag value, then writes it to the DB on
// release. The write resolves BEFORE the live query delivers the new row: a
// node that clears its drag value at that point renders the OLD stored value
// for a frame or more, and the dragged element flashes back to where it
// started.
//
// This hook keeps the committed value as a "pending" one for as long as the
// stored value is still the one the drag started from. As soon as the stored
// value changes — the write landed, or anything else wrote it (undo, another
// edit) — the pending value is dropped and the store wins. Purely
// data-driven: no timer, nothing to await.
//
// The pending values live in a module-level store, keyed by `key` (e.g.
// `<annotationId>:extensionOffset`), NOT in component state: the same
// annotation is rendered by different component instances over time
// (StaticMapContent while unselected, EditedObjectLayer once selected), and
// a selection change on release must not lose the pending value.
//
// Usage:
//   const [pending, setPending, clearPending] =
//     usePendingCommitValue(`${id}:extensionOffset`, stored);
//   const shown = dragValue ?? pending ?? stored;
//   // on release, in the same handler tick as clearing the drag value:
//   setPending(committed);  // then write; clearPending() if the write throws
//
// `storedValue` is compared by value (JSON), so plain objects ({x, y}) work
// whatever their identity. Do NOT call `setPending` with a value equal to the
// stored one: the store would never change, so the entry would stay until
// the next write of that field (skip the DB write too — it is a no-op).

const _entries = new Map(); // key → { value, baseKey }
const _listeners = new Set();

function emit() {
  _listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

const serialize = (v) => JSON.stringify(v ?? null);

export default function usePendingCommitValue(key, storedValue) {
  const storedKey = serialize(storedValue);

  // Entry objects are never mutated: a stable snapshot per key.
  const entry = useSyncExternalStore(subscribe, () =>
    key ? _entries.get(key) : undefined
  );

  // Pending only while the stored value is still the pre-commit one.
  const isStale = Boolean(entry) && entry.baseKey !== storedKey;
  const active = entry && !isStale ? entry : null;

  // The store moved on since the commit: drop the entry, so that it cannot
  // come back if the stored value later returns to the old one (undo).
  useEffect(() => {
    if (isStale && _entries.get(key) === entry) {
      _entries.delete(key);
      emit();
    }
  }, [isStale, key, entry]);

  const setPending = useCallback(
    (value) => {
      if (!key) return;
      _entries.set(key, { value, baseKey: storedKey });
      emit();
    },
    [key, storedKey]
  );

  const clearPending = useCallback(() => {
    if (!key || !_entries.has(key)) return;
    _entries.delete(key);
    emit();
  }, [key]);

  return [active ? active.value : null, setPending, clearPending];
}
