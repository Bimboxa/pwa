import db, { withSystemWrite } from "App/db/db";
import { withoutUndo } from "App/db/undoManager";
import { nanoid } from "@reduxjs/toolkit";
import JSZip from "jszip";

import remapDexieExportIds from "Features/krtoFile/utils/remapDexieExportIds";
import dedupImportedResourcesBySourceKey from "Features/krtoFile/utils/dedupImportedResourcesBySourceKey";
import getImportingUserIdMaster from "Features/krtoFile/utils/getImportingUserIdMaster";
import pickReusableBaseMaps from "Features/krtoFile/utils/pickReusableBaseMaps";

export default async function loadKrtoZip(file, options) {
  if (!file) throw new Error("Fichier invalide");

  console.log("Loading KRTO ZIP, size:", file.size);

  const importTag = nanoid();
  const loadDataToProjectId = options?.loadDataToProjectId;
  const loadDataToScopeId = options?.loadDataToScopeId;
  // Authoritative project fields (name, clientRef, type…) applied over the
  // zip's project row. The zip snapshot goes stale when the project is
  // renamed / re-numbered server-side after the push: the scopeConfiguration
  // metadata (projectName / projectNum) is the reference, not the zip.
  const projectOverrides = Object.fromEntries(
    Object.entries(options?.projectOverrides ?? {}).filter(
      ([, v]) => v !== undefined && v !== null
    )
  );
  // Duplicate: regenerate every id and re-own to the importer so the copy is
  // fully independent and editable (see remapDexieExportIds).
  const duplicate = options?.duplicate;
  // Duplicate INTO an existing local project (instead of a new one): the
  // copied scope and its content (base maps included) are attached to that
  // project, whose own row is left untouched. `scopeName` renames the copy.
  const duplicateIntoProjectId = duplicate
    ? (options?.duplicateIntoProjectId ?? null)
    : null;
  const duplicateScopeName = options?.scopeName;
  // Duplicate into a project that already holds some of the zip's base maps
  // (a Krto zip loaded back into its own project): point the copy at the
  // existing base maps instead of re-creating them (see pickReusableBaseMaps).
  const reuseExistingBaseMaps = Boolean(
    duplicateIntoProjectId && options?.reuseExistingBaseMaps
  );
  let duplicatedScopeId = null;
  // Merge: keep local data — drop the zip's identity rows (projects/scopes)
  // and only import rows that are new locally or more recently modified than
  // the local row (per-row updatedAt ?? createdAt).
  const merge = options?.merge;
  // Re-own every imported audited row to the importing user (same rule as
  // remapDexieExportIds), so recovered records are editable by the importer.
  const reownToImportingUser = options?.reownToImportingUser;
  const importingUserIdMaster = reownToImportingUser
    ? getImportingUserIdMaster()
    : null;

  // System write: import & tag-cleanup write records owned by other users.
  // withoutUndo: a whole-krto import must not be undoable record-by-record
  // (it would otherwise push one undo entry per imported annotation/point).
  return withSystemWrite(() =>
    withoutUndo(async () => {
      // Merge-mode settings carve-out (see the MERGE block): the incoming
      // scopes row is captured before being dropped so its baseMapsSettings
      // can follow the newest-wins rule after the import.
      let incomingScopeRow = null;
      const getRowTs = (row) => {
        const raw = row?.updatedAt ?? row?.createdAt;
        const ts = raw ? new Date(raw).getTime() : NaN;
        return Number.isNaN(ts) ? null : ts;
      };

      try {
        // 1. Ouvrir le ZIP
        const zip = await JSZip.loadAsync(file);

        // 2. Lire le JSON principal — the canonical entry first, then any
        // `.json` for legacy zips (a project export carries a manifest.json
        // too, which must never be mistaken for the dexie export).
        const jsonFile =
          zip.file("project_data.json") ??
          Object.values(zip.files).find(
            (f) => !f.dir && f.name.endsWith(".json")
          );
        if (!jsonFile) throw new Error("JSON introuvable dans le ZIP");

        const jsonContent = await jsonFile.async("text");
        const jsonData = JSON.parse(jsonContent);

        // Keep binaries out of the JSON: dexie-export-import's SAX parser caps textNode at 10 MB.
        const imageEntries = Object.values(zip.files).filter(
          (f) => !f.dir && f.name.startsWith("images/")
        );
        let imageBuffers = new Map();
        await Promise.all(
          imageEntries.map(async (entry) => {
            const fileName = entry.name.slice("images/".length);
            const arrayBuffer = await entry.async("arraybuffer");
            imageBuffers.set(fileName, arrayBuffer);
          })
        );

        // Récupérer l'ID du scope original depuis le JSON pour le remapping
        const scopesTableData = jsonData.data.data.find(
          (t) => t.tableName === "scopes"
        );
        const originalScopeId = scopesTableData?.rows?.[0]?.id;

        // --- DUPLICATE ---
        // Regenerate every id and re-own to the importer so the imported krto
        // is a fully independent, editable copy (a new project + new scope that
        // coexist with the original instead of overwriting it under
        // overwriteValues:true). The generic remap replaces the
        // loadDataToProjectId/loadDataToScopeId transform below.
        if (duplicate) {
          const projectsTableData = jsonData.data.data.find(
            (t) => t.tableName === "projects"
          );
          const originalProjectId = projectsTableData?.rows?.[0]?.id;

          // Drop local sync state: a duplicated scope is a brand-new local
          // scope, not yet linked to any remote sync (syncFiles keys on `path`
          // and would otherwise collide with / overwrite the original's rows).
          jsonData.data.data = jsonData.data.data.filter(
            (t) => t.tableName !== "syncFiles"
          );

          // Before the remap: a row removed here gets no new id, so every
          // reference to it keeps pointing at the local record.
          if (reuseExistingBaseMaps) {
            const getIds = (tableName) =>
              (
                jsonData.data.data.find((t) => t.tableName === tableName)
                  ?.rows ?? []
              )
                .map((row) => row?.id)
                .filter(Boolean);
            const baseMapIds = getIds("baseMaps");
            const listingIds = getIds("listings");
            const { droppedFileNames } = pickReusableBaseMaps(jsonData, {
              targetProjectId: duplicateIntoProjectId,
              localBaseMaps: baseMapIds.length
                ? await db.baseMaps.bulkGet(baseMapIds)
                : [],
              localListings: listingIds.length
                ? await db.listings.bulkGet(listingIds)
                : [],
            });
            for (const fileName of droppedFileNames) {
              imageBuffers.delete(fileName);
            }
          }

          const newProjectId = duplicateIntoProjectId ?? nanoid();
          const newScopeId = nanoid();
          duplicatedScopeId = newScopeId;

          // Identity of the copy (same rule as loadProjectExportZip): detach
          // the new project from the référentiel — the dashboard attaches
          // remote scopeConfigurations by project idMaster, so keeping it
          // would list the ORIGINAL scope's configurations under the copy.
          for (const row of projectsTableData?.rows ?? []) {
            if (row) delete row.idMaster;
          }

          const { fileNameMap } = remapDexieExportIds(jsonData, {
            importingUserIdMaster: getImportingUserIdMaster(),
            overrideIds: {
              projects: originalProjectId
                ? { [originalProjectId]: newProjectId }
                : {},
              scopes: originalScopeId ? { [originalScopeId]: newScopeId } : {},
            },
          });

          if (duplicateIntoProjectId) {
            // The target project row is the reference: importing the zip's
            // one (remapped onto the same id) would overwrite its name /
            // number / référentiel link under overwriteValues:true.
            // relsScopeListing: links to listings of other scopes are
            // same-project only — the linked content stays in the source
            // project.
            jsonData.data.data = jsonData.data.data.filter(
              (t) =>
                t.tableName !== "projects" && t.tableName !== "relsScopeListing"
            );
            if (duplicateScopeName) {
              for (const row of scopesTableData?.rows ?? []) {
                if (row) row.name = duplicateScopeName;
              }
            }
          }

          // Re-key the image buffers by the new file names so the transform
          // below injects the right binary for each remapped `files` row.
          const remappedBuffers = new Map();
          for (const [oldName, arrayBuffer] of imageBuffers.entries()) {
            remappedBuffers.set(fileNameMap[oldName] || oldName, arrayBuffer);
          }
          imageBuffers = remappedBuffers;

          // Points: the duplicated copy lives entirely in the new scope. The
          // generic remap above only rewrites scopeId values equal to the
          // original scope's id — force the rest too (a point created while
          // another scope was selected carries that foreign scopeId; keeping
          // it would let a clear/purge of that scope delete the copy's
          // geometry).
          const pointsTable = jsonData.data.data.find(
            (t) => t.tableName === "points"
          );
          if (pointsTable?.rows) {
            for (const row of pointsTable.rows) {
              if (row) row.scopeId = newScopeId;
            }
          }
        }

        // --- MERGE ---
        // Keep local data. Identity rows (projects/scopes) are always the
        // local ones (importing another user's scope row would flip the scope
        // to their ownership / privacy and lock it read-only) — except the
        // scope's baseMapsSettings, carved out after the import. For every
        // other table, an incoming row is imported only when it is new
        // locally or more recently modified than the local row — rows dropped
        // here leave the local rows untouched despite overwriteValues:true.
        if (merge && !duplicate) {
          for (const t of jsonData.data.data) {
            if (!t.rows?.length) continue;

            if (t.tableName === "projects" || t.tableName === "scopes") {
              if (t.tableName === "scopes") {
                incomingScopeRow =
                  t.rows.find((r) => r?.id === originalScopeId) ?? t.rows[0];
              }
              t.rows = [];
              continue;
            }

            let table;
            try {
              table = db.table(t.tableName);
            } catch {
              continue; // unknown table — acceptMissingTables parity
            }
            const keyPath = table.schema.primKey.keyPath;
            if (typeof keyPath !== "string") continue;

            // Reads are NOT filtered by the soft-delete middleware (it only
            // intercepts mutate), so local tombstones take part in the
            // comparison — an incoming live row does not resurrect a row the
            // local user deleted more recently.
            const keys = t.rows.map((row) => row?.[keyPath]);
            const validKeys = keys.filter((k) => k != null);
            const localRows = await table.bulkGet(validKeys);
            const localByKey = new Map(
              validKeys.map((k, i) => [k, localRows[i]])
            );

            t.rows = t.rows.filter((row) => {
              const key = row?.[keyPath];
              const local = key != null ? localByKey.get(key) : undefined;
              if (!local) return true; // novelty — import it
              const incomingTs = getRowTs(row);
              if (incomingTs == null) return false; // no timestamp — keep local
              const localTs = getRowTs(local);
              if (localTs == null) return true;
              return incomingTs > localTs;
            });
          }
        }

        // 3ter. PDF page resources already present locally (same content
        // key) are reused instead of duplicated.
        await dedupImportedResourcesBySourceKey(jsonData, {
          targetProjectId: loadDataToProjectId ?? null,
        });

        // 4. Créer le Blob JSON pour Dexie
        const jsonBlob = new Blob([JSON.stringify(jsonData)], {
          type: "application/json",
        });

        // 5. Import avec injection des ArrayBuffer via transform
        await db.import(jsonBlob, {
          overwriteValues: true,
          acceptVersionDiff: true,
          acceptMissingTables: true,
          chunkSizeBytes: 15 * 1024 * 1024,
          noTransaction: false,

          transform: (table, value) => {
            // 1. Injection des ArrayBuffer pour les files (depuis le ZIP)
            if (table === "files" && value.fileName) {
              const arrayBuffer = imageBuffers.get(value.fileName);
              if (arrayBuffer) {
                value.fileArrayBuffer = arrayBuffer;
              }
            }

            // 2. Remapping projectId
            if (loadDataToProjectId) {
              if (table === "projects") {
                value = { ...value, id: loadDataToProjectId };
              } else if ("projectId" in value) {
                value = { ...value, projectId: loadDataToProjectId };
              }
            }

            // 3. Remapping scopeId
            if (loadDataToScopeId && originalScopeId) {
              if (table === "scopes" && value.id === originalScopeId) {
                value = { ...value, id: loadDataToScopeId };
              } else if (
                "scopeId" in value &&
                value.scopeId === originalScopeId
              ) {
                value = { ...value, scopeId: loadDataToScopeId };
              }
              // Points: every point in a krto belongs to the exported scope's
              // snapshot (they're filtered by annotation reference at export).
              // Force the target scope even when the row carries a stale /
              // foreign scopeId, so a later clear/purge of another scope can't
              // delete the restored geometry.
              if (table === "points" && value.scopeId !== loadDataToScopeId) {
                value = { ...value, scopeId: loadDataToScopeId };
              }
            }

            // 3bis. Re-own imported audited rows to the importing user (same
            // rule as remapDexieExportIds) so recovered records are editable.
            if (
              reownToImportingUser &&
              ("createdByUserIdMaster" in value ||
                "updatedByUserIdMaster" in value)
            ) {
              value = {
                ...value,
                createdByUserIdMaster: importingUserIdMaster,
              };
              delete value.updatedByUserIdMaster;
            }

            // 4. Tag le projet pour le retrouver après import + champs projet
            // de référence (métadonnées scopeConfiguration) sur la ligne du zip
            if (table === "projects") {
              value = { ...value, ...projectOverrides, __importTag: importTag };
            }

            return { value };
          },
          progressCallback: (progress) => {
            console.log(
              `Import: ${Math.round((progress.completedRows / progress.totalRows) * 100)}%`
            );
            return true;
          },
        });
      } catch (error) {
        console.error("Erreur import KRTO ZIP:", error);
        throw new Error(`Import failed: ${error.message}`);
      }

      // 6. Merge mode: the zip's projects/scopes rows were dropped — the
      // local couple is the reference. Apply the authoritative project
      // metadata (scopeConfiguration overrides) to the local project row.
      if (merge && !duplicate) {
        const localProject = loadDataToProjectId
          ? await db.projects.get(loadDataToProjectId)
          : null;
        if (localProject && Object.keys(projectOverrides).length) {
          await db.projects.update(localProject.id, projectOverrides);
        }
        // Settings carve-out: the scopes row was dropped above to protect
        // ownership/privacy fields, but baseMapsSettings is plain scope
        // config and follows the same newest-wins rule as content tables.
        if (loadDataToScopeId && incomingScopeRow?.baseMapsSettings) {
          const localScopeRow = await db.scopes.get(loadDataToScopeId);
          const incomingTs = getRowTs(incomingScopeRow);
          const localTs = getRowTs(localScopeRow);
          if (
            localScopeRow &&
            incomingTs != null &&
            (localTs == null || incomingTs > localTs)
          ) {
            await db.scopes.update(loadDataToScopeId, {
              baseMapsSettings: incomingScopeRow.baseMapsSettings,
            });
          }
        }
        const localScope = loadDataToScopeId
          ? await db.scopes.get(loadDataToScopeId)
          : null;
        return {
          project: localProject
            ? { ...localProject, ...projectOverrides }
            : null,
          scope: localScope,
        };
      }

      // 6bis. Duplicate into an existing project: no imported project row
      // to find by tag — the target project and the new scope are known.
      if (duplicateIntoProjectId) {
        return {
          project: await db.projects.get(duplicateIntoProjectId),
          scope: duplicatedScopeId
            ? await db.scopes.get(duplicatedScopeId)
            : null,
        };
      }

      // 6. Nettoyage du tag et retour du projet + scope
      const project = await db.projects
        .where("__importTag")
        .equals(importTag)
        .first();
      if (project) {
        await db.projects.update(project.id, { __importTag: undefined });
      }

      // Retrouver le scope importé (1 seul scope par krto)
      const scope = project
        ? await db.scopes.where("projectId").equals(project.id).first()
        : null;

      // --- DEBUG: vérifier ce qui a été importé pour le scope ---
      if (scope) {
        const allListings = await db.listings
          .where("scopeId")
          .equals(scope.id)
          .toArray();
        const liveListings = allListings.filter((l) => !l.deletedAt);
        const portfolioListings = liveListings.filter(
          (l) => l?.entityModel?.type === "PORTFOLIO_PAGE"
        );
        const allPages = await db.portfolioPages
          .where("scopeId")
          .equals(scope.id)
          .toArray();
        const livePages = allPages.filter((p) => !p.deletedAt);
        const allContainers = await db.portfolioBaseMapContainers
          .where("scopeId")
          .equals(scope.id)
          .toArray();
        const liveContainers = allContainers.filter((c) => !c.deletedAt);

        console.log("[loadKrtoZip][DEBUG] import done", {
          projectId: project?.id,
          scopeId: scope.id,
          scopeName: scope.name,
          listings: {
            total: allListings.length,
            live: liveListings.length,
            portfolioPageType: portfolioListings.length,
            portfolioListings: portfolioListings.map((l) => ({
              id: l.id,
              name: l.name,
              entityModelKey: l.entityModelKey,
              entityModelType: l?.entityModel?.type,
              deletedAt: l.deletedAt,
            })),
          },
          portfolioPages: {
            total: allPages.length,
            live: livePages.length,
            byListingId: livePages.reduce((acc, p) => {
              acc[p.listingId] = (acc[p.listingId] || 0) + 1;
              return acc;
            }, {}),
          },
          portfolioBaseMapContainers: {
            total: allContainers.length,
            live: liveContainers.length,
            byPortfolioPageId: liveContainers.reduce((acc, c) => {
              acc[c.portfolioPageId] = (acc[c.portfolioPageId] || 0) + 1;
              return acc;
            }, {}),
          },
        });
      }

      return { project, scope };
    })
  );
}
