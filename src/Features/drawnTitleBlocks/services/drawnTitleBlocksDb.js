import Dexie from "dexie";
import { nanoid } from "@reduxjs/toolkit";

// Drawn title blocks (« cartouches dessinés ») and organisation referentials:
// device-local configuration, deliberately OUTSIDE appDB (same choice as the
// favorite base maps): never in a Krto zip, a project export or a sync, and
// it survives the deletion of any project.
//
// titleBlocks: light rows listed by the Configuration page
//   {id, name, format ("A4".."A0"), orientation ("landscape"|"portrait"),
//    isActive (the one used for its format + orientation), hasContent,
//    counts: {annotations, fields}, createdAt, updatedAt}
// payloads: heavy part, read on demand
//   {id, snapshot (raw rows, re-opened by the editor project),
//    render: {imageSize, annotations (resolved, pixel space), fields}}
// referentials: organisation variables {id, label, value, sortIndex}, and
//   device-local overrides of built-in values that have no editable source
//   (user name): {id: "builtIn:<key>", builtInKey, value}
const titleBlocksDb = new Dexie("krto-drawn-title-blocks");

titleBlocksDb.version(1).stores({
  titleBlocks: "id,updatedAt",
  payloads: "id",
  referentials: "id",
});

// title blocks

export function listDrawnTitleBlocks() {
  return titleBlocksDb.titleBlocks.orderBy("updatedAt").reverse().toArray();
}

export function getDrawnTitleBlock(id) {
  if (!id) return Promise.resolve(null);
  return titleBlocksDb.titleBlocks.get(id).then((row) => row ?? null);
}

export async function getDrawnTitleBlockPayload(id) {
  if (!id) return null;
  return (await titleBlocksDb.payloads.get(id)) ?? null;
}

// The title block used for a sheet: the active one of this format +
// orientation that was saved at least once from the editor.
export async function getActiveDrawnTitleBlock({ format, orientation }) {
  if (!format || !orientation) return null;
  const rows = await titleBlocksDb.titleBlocks.toArray();
  const row = rows.find(
    (r) =>
      r.isActive &&
      r.hasContent &&
      r.format === format &&
      r.orientation === orientation
  );
  if (!row) return null;
  const payload = await titleBlocksDb.payloads.get(row.id);
  if (!payload?.render) return null;
  return { ...row, render: payload.render };
}

export async function createDrawnTitleBlock({ name, format, orientation }) {
  const now = new Date().toISOString();
  const siblings = await titleBlocksDb.titleBlocks.toArray();
  const hasActiveSibling = siblings.some(
    (r) => r.isActive && r.format === format && r.orientation === orientation
  );
  const row = {
    id: nanoid(),
    name: name?.trim() || "Cartouche",
    format,
    orientation,
    // first title block of its sheet: used right away once drawn
    isActive: !hasActiveSibling,
    hasContent: false,
    counts: { annotations: 0, fields: 0 },
    createdAt: now,
    updatedAt: now,
  };
  await titleBlocksDb.titleBlocks.add(row);
  return row;
}

export function renameDrawnTitleBlock(id, name) {
  const cleanName = name?.trim();
  if (!cleanName) return Promise.resolve();
  return titleBlocksDb.titleBlocks.update(id, { name: cleanName });
}

// At most one active title block per format + orientation.
export function setDrawnTitleBlockActive(id, isActive) {
  return titleBlocksDb.transaction(
    "rw",
    titleBlocksDb.titleBlocks,
    async () => {
      const row = await titleBlocksDb.titleBlocks.get(id);
      if (!row) return;
      if (isActive) {
        const rows = await titleBlocksDb.titleBlocks.toArray();
        for (const other of rows) {
          if (
            other.id !== id &&
            other.isActive &&
            other.format === row.format &&
            other.orientation === row.orientation
          ) {
            await titleBlocksDb.titleBlocks.update(other.id, {
              isActive: false,
            });
          }
        }
      }
      await titleBlocksDb.titleBlocks.update(id, {
        isActive: Boolean(isActive),
      });
    }
  );
}

// Content saved from the editor project (Export tool).
export function saveDrawnTitleBlockContent({ id, snapshot, render }) {
  return titleBlocksDb.transaction(
    "rw",
    titleBlocksDb.titleBlocks,
    titleBlocksDb.payloads,
    async () => {
      await titleBlocksDb.payloads.put({ id, snapshot, render });
      await titleBlocksDb.titleBlocks.update(id, {
        hasContent: true,
        counts: {
          annotations: render?.annotations?.length ?? 0,
          fields: render?.fields?.length ?? 0,
        },
        updatedAt: new Date().toISOString(),
      });
    }
  );
}

export function deleteDrawnTitleBlock(id) {
  return titleBlocksDb.transaction(
    "rw",
    titleBlocksDb.titleBlocks,
    titleBlocksDb.payloads,
    async () => {
      await titleBlocksDb.titleBlocks.delete(id);
      await titleBlocksDb.payloads.delete(id);
    }
  );
}

// referentials

export async function listReferentials() {
  const rows = await titleBlocksDb.referentials.toArray();
  return rows
    .filter((row) => !row.builtInKey)
    .sort((a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0));
}

// {[builtInKey]: value} of the overridden built-in referentials.
export async function getBuiltInReferentialOverrides() {
  const rows = await titleBlocksDb.referentials.toArray();
  const overrides = {};
  rows.forEach((row) => {
    if (row.builtInKey) overrides[row.builtInKey] = row.value ?? "";
  });
  return overrides;
}

// An empty value removes the override (back to the source value).
export function setBuiltInReferentialOverride(builtInKey, value) {
  const id = `builtIn:${builtInKey}`;
  if (!value) return titleBlocksDb.referentials.delete(id);
  return titleBlocksDb.referentials.put({ id, builtInKey, value });
}

export async function createReferential({ label = "", value = "" } = {}) {
  const rows = await titleBlocksDb.referentials.toArray();
  const sortIndex = rows.reduce((max, r) => Math.max(max, r.sortIndex ?? 0), 0);
  const row = { id: nanoid(), label, value, sortIndex: sortIndex + 1 };
  await titleBlocksDb.referentials.add(row);
  return row;
}

export function updateReferential(id, updates) {
  return titleBlocksDb.referentials.update(id, updates);
}

export function deleteReferential(id) {
  return titleBlocksDb.referentials.delete(id);
}

export default titleBlocksDb;
