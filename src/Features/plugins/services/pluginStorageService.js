import Dexie from "dexie";

// Documents a plugin keeps per scope (its own project file, settings…),
// behind the "storage" permission.
//
// First integration example: kept in a SEPARATE IndexedDB database so the
// main schema (App/db/db.js) is untouched — no version bump shared with the
// other branches. Consequence: these documents are local to the browser,
// neither synced nor shipped in the Krto zip. Moving them to a table of the
// main database is the follow-up once the contract is validated.
const pluginsDb = new Dexie("bimboxa-plugins");

pluginsDb.version(1).stores({
  pluginData: "id,scopeId,pluginKey",
});

const MAX_KEY_LENGTH = 100;

function getRowId({ scopeId, pluginKey, key }) {
  if (!scopeId) throw new Error("No scope selected");
  if (typeof key !== "string" || !key || key.length > MAX_KEY_LENGTH)
    throw new Error("Invalid storage key");
  return `${scopeId}:${pluginKey}:${key}`;
}

export async function getPluginData({ scopeId, pluginKey, key }) {
  const row = await pluginsDb.pluginData.get(
    getRowId({ scopeId, pluginKey, key })
  );
  return row?.value ?? null;
}

export async function setPluginData({
  scopeId,
  projectId,
  pluginKey,
  key,
  value,
}) {
  const id = getRowId({ scopeId, pluginKey, key });
  if (value === null || value === undefined) {
    await pluginsDb.pluginData.delete(id);
    return true;
  }
  await pluginsDb.pluginData.put({
    id,
    scopeId,
    projectId,
    pluginKey,
    key,
    value,
    updatedAt: new Date().toISOString(),
  });
  return true;
}
