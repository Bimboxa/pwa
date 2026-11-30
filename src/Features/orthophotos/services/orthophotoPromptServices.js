import JSZip from "jszip";
import { nanoid } from "@reduxjs/toolkit";
import { generateKeyBetween } from "fractional-indexing";

import db from "App/db/db";

import downloadBlob from "Features/files/utils/downloadBlob";
import generateThumbnail from "Features/images/utils/generateThumbnail";
import getImageSizeAsync from "Features/images/utils/getImageSizeAsync";
import { slugify } from "Features/promptIa/services/buildPromptIaZip";
import { isIgnoredPath } from "Features/promptIaProject/utils/readDroppedEntries";
import { normalizeZipPath } from "Features/promptIaProject/utils/parsePromptIaProjectOutput";
import { testIsWhitePageImage } from "Features/baseMaps/utils/createWhitePageImage";

import instructionsBody from "../docs/PROMPT_IA_ORTHOPHOTO_INSTRUCTIONS.md?raw";
import parseOrthophotoPromptOutput from "../utils/parseOrthophotoPromptOutput";
import compressImageFile from "../utils/compressImageFile";
import {
  buildCaptureContext,
  findCapture,
  parseCaptureSession,
} from "../utils/captureSession";
import {
  addOrthophotosService,
  buildOrthophotoImageAsync,
  getNextOrthophotoName,
  getOrthophotosOfBaseMap,
  getOrthophotoSourceFileName,
  isPendingOrthophoto,
} from "./orthophotoServices";

// « Ajouter des photos » of the Orthophotos tool — the Prompt IA round trip
// that turns the photos of an orthomosaic base map into its mosaic:
//   1. the dropped photos become PENDING db.orthophotos rows (original image
//      only, plus the sensor readings of the shot when the capture session
//      json is dropped with them);
//   2. buildOrthophotoPromptZip: INSTRUCTIONS.md + contexte.json (with the
//      sensor readings) + the photos (+ the current mosaic) for an external
//      AI chat;
//   3. readOrthophotoResultZip + applyOrthophotoResultService: the returned
//      zip (orthophoto.json + mosaic + unit orthophotos) replaces the base
//      map image and fills the rows.
// See docs/baseMaps/ORTHOPHOTOS.md.

const IMAGE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
const getExtension = (name) =>
  String(name ?? "")
    .split(".")
    .pop()
    .toLowerCase();
export const getImageType = (name) => IMAGE_TYPES[getExtension(name)] ?? null;
const isZip = (file) =>
  getExtension(file?.name) === "zip" ||
  file?.type === "application/zip" ||
  file?.type === "application/x-zip-compressed";

const naturalCompare = (a, b) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/**
 * Photos of a drop / a file pick: plain images, the images of the dropped
 * folders and the images of the dropped zips, in natural path order.
 *
 * @param {Array<{path: string, file: File}>} entries
 * @param {Object} [options]
 * @param {boolean} [options.withCaptureSessions] - also read the capture
 *   session json files of the drop (see utils/captureSession)
 * @returns {Promise<{files: File[], skipped: string[], captureSessions: Array<{session, photos}>}>}
 *   `skipped`: paths that are not PNG / JPEG / WebP images (HEIC, raw files,
 *   documents…)
 */
export async function readPhotoFilesFromEntries(
  entries = [],
  { withCaptureSessions = false } = {}
) {
  const photos = [];
  const skipped = [];
  const captureSessions = [];
  // true: the json was a capture session (kept out of `skipped`)
  const readCaptureSession = async (path, readText) => {
    if (!withCaptureSessions || getExtension(path) !== "json") return false;
    try {
      const parsed = parseCaptureSession(JSON.parse(await readText()));
      if (parsed) captureSessions.push(parsed);
      return Boolean(parsed);
    } catch {
      return false;
    }
  };
  for (const entry of entries) {
    if (!entry?.file || isIgnoredPath(entry.path)) continue;
    if (isZip(entry.file)) {
      let zip;
      try {
        zip = await JSZip.loadAsync(entry.file);
      } catch {
        skipped.push(entry.path);
        continue;
      }
      for (const zipFile of Object.values(zip.files)) {
        const path = normalizeZipPath(zipFile.name);
        if (zipFile.dir || isIgnoredPath(path)) continue;
        const type = getImageType(path);
        if (!type) {
          const isSession = await readCaptureSession(path, () =>
            zipFile.async("string")
          );
          if (!isSession) skipped.push(`${entry.path}/${path}`);
          continue;
        }
        const blob = await zipFile.async("blob");
        photos.push({
          path: `${entry.path}/${path}`,
          file: new File([blob], path.split("/").pop(), { type }),
        });
      }
      continue;
    }
    if (getImageType(entry.file.name) || getImageType(entry.path)) {
      photos.push({ path: entry.path, file: entry.file });
    } else {
      const isSession = await readCaptureSession(entry.path, () =>
        entry.file.text()
      );
      if (!isSession) skipped.push(entry.path);
    }
  }
  photos.sort((a, b) => naturalCompare(a.path, b.path));
  return { files: photos.map((p) => p.file), skipped, captureSessions };
}

// Adds the photos to the base map as PENDING orthophotos, named after the
// existing ones ("P01", "P02"…), in one transaction.
// `captureSessions` (optional): each photo found in a session keeps the
// sensor readings of its shot (`capture`); those photos come first, in
// shooting order, so that the names follow the shots.
export async function addPendingPhotosService({
  baseMap,
  files,
  captureSessions = [],
}) {
  if (!baseMap?.id || !files?.length) return [];
  const existing = await getOrthophotosOfBaseMap(baseMap.id);
  const named = [...existing];
  const shots = files.map((sourceFile, index) => ({
    sourceFile,
    index,
    capture: findCapture(captureSessions, sourceFile.name),
  }));
  const getRank = (shot) =>
    !shot.capture
      ? Infinity
      : Number.isFinite(shot.capture.photo.seq)
        ? shot.capture.photo.seq
        : Number.MAX_SAFE_INTEGER;
  shots.sort((a, b) => {
    const [rankA, rankB] = [getRank(a), getRank(b)];
    return rankA === rankB ? a.index - b.index : rankA < rankB ? -1 : 1;
  });
  const items = shots.map(({ sourceFile, capture }) => {
    const name = getNextOrthophotoName(named);
    named.push({ name });
    return { name, sourceFile, ...(capture && { capture }) };
  });
  return addOrthophotosService({ baseMap, items });
}

// Gives the photos already on the base map the sensor readings of their shot
// (a session json dropped after the photos). Rows that have readings keep
// them. → number of rows updated
export async function attachCaptureSessionsService({
  baseMapId,
  captureSessions = [],
}) {
  if (!baseMapId || captureSessions.length === 0) return 0;
  const rows = await getOrthophotosOfBaseMap(baseMapId);
  const updates = [];
  for (const row of rows) {
    if (row.capture) continue;
    const capture = findCapture(
      captureSessions,
      getOrthophotoSourceFileName(row)
    );
    if (capture) updates.push({ key: row.id, changes: { capture } });
  }
  if (updates.length > 0) await db.orthophotos.bulkUpdate(updates);
  return updates.length;
}

export async function readStoredFile(fileName) {
  if (!fileName) return null;
  const record = await db.files.get(fileName);
  if (!record?.fileArrayBuffer) return null;
  return {
    blob: new Blob([record.fileArrayBuffer], {
      type: record.fileMime || "application/octet-stream",
    }),
    extension:
      Object.keys(IMAGE_TYPES).find(
        (ext) => IMAGE_TYPES[ext] === record.fileMime
      ) ?? getExtension(record.srcFileName ?? fileName),
  };
}

function buildInstructionsMarkdown(context) {
  const { baseMap, photos } = context;
  const captureCount = photos.filter((p) => p.capture).length;
  const newCount = photos.filter((p) => p.status === "NEW").length;
  const removedNames = baseMap.removedPhotoNames ?? [];
  const mosaicRequest = !baseMap.mosaic
    ? ""
    : removedNames.length > 0
      ? `Le fond de plan a déjà une mosaïque (\`${baseMap.mosaic.file}\`, ${baseMap.mosaic.width} × ${baseMap.mosaic.height} px) : **recompose-la à partir des seules photos listées ci-dessous**, en conservant son cadre. Retire les ${removedNames.length} photo(s) écartée(s) (${removedNames.join(", ")})${newCount > 0 ? ` et ajoute les ${newCount} nouvelle(s) photo(s)` : ""}.`
      : `Le fond de plan a déjà une mosaïque (\`${baseMap.mosaic.file}\`, ${baseMap.mosaic.width} × ${baseMap.mosaic.height} px) : ajoute-lui les ${newCount} nouvelle(s) photo(s) en conservant son cadre.`;
  const lines = [
    `# Orthomosaïque — ${baseMap.name}`,
    "",
    "> Suis ces instructions jusqu'au bout, puis renvoie le zip demandé dans",
    "> la section « Forme de la réponse ».",
    "",
    "## Demande",
    "",
    `**Fond de plan** : ${baseMap.name}`,
    "",
    baseMap.mosaic
      ? mosaicRequest
      : `Le fond de plan est vide : assemble les ${photos.length} photo(s) en une orthomosaïque.`,
    "",
    ...(captureCount > 0
      ? [
          "",
          `**Données de prise de vue** : ${captureCount} photo(s) sur ${photos.length} ont les mesures des capteurs de l'iPhone (\`photos[].capture\` de \`contexte.json\`). Sers-t'en comme décrit dans la section « Données de prise de vue ».`,
        ]
      : []),
    "",
    "**Fichiers**",
    "",
    "- `contexte.json` — données de la demande (à lire en premier)",
    ...(baseMap.mosaic
      ? [`- \`${baseMap.mosaic.file}\` — mosaïque actuelle`]
      : []),
    ...photos.map(
      (p) =>
        `- \`${p.file}\` — ${p.name}${p.status === "PLACED" ? " (déjà assemblée)" : ""}${p.capture ? " — capteurs" : ""}`
    ),
    "",
    "---",
    "",
    instructionsBody.trim(),
    "",
  ];
  return lines.join("\n");
}

/**
 * Builds (and downloads) `prompt-ia-orthophoto-<name>.zip`: INSTRUCTIONS.md,
 * contexte.json, the original photos under `donnees/photos/` and the current
 * mosaic of the base map when it has one.
 *
 * @param {Object} params
 * @param {Object} params.baseMap - hydrated BaseMap
 * @param {boolean} [params.download=true]
 * @returns {Promise<{ok: true, fileName, sizeBytes, photosCount, missing: string[], blob}
 *   | {ok: false, error: string}>} `missing`: photos whose original file is
 *   not on this device (left out of the zip)
 */
export async function buildOrthophotoPromptZip({ baseMap, download = true }) {
  if (!baseMap?.id) return { ok: false, error: "Aucun fond de plan." };
  // the photos unchecked in the tool are left out of the request; the ones
  // already assembled are named, so that the model takes them off the mosaic
  const allOrthophotos = await getOrthophotosOfBaseMap(baseMap.id);
  const orthophotos = allOrthophotos.filter((o) => !o.isExcluded);
  const removedPhotoNames = allOrthophotos
    .filter((o) => o.isExcluded && !isPendingOrthophoto(o))
    .map((o) => o.name);

  const zip = new JSZip();
  const photos = [];
  const captureItems = [];
  const missing = [];
  for (const orthophoto of orthophotos) {
    const stored = await readStoredFile(orthophoto.sourceImage?.fileName);
    if (!stored) {
      missing.push(orthophoto.name);
      continue;
    }
    const file = `donnees/photos/${orthophoto.name}.${stored.extension}`;
    zip.file(file, stored.blob, { compression: "STORE" });
    const pending = isPendingOrthophoto(orthophoto);
    photos.push({
      name: orthophoto.name,
      file,
      width: orthophoto.sourceImage.imageSize?.width ?? null,
      height: orthophoto.sourceImage.imageSize?.height ?? null,
      status: pending ? "NEW" : "PLACED",
      ...(!pending && {
        station: orthophoto.station ?? null,
        corners: orthophoto.corners ?? null,
      }),
    });
    captureItems.push({ ...photos.at(-1), capture: orthophoto.capture });
  }
  if (photos.length === 0)
    return { ok: false, error: "Aucune photo d'origine à envoyer." };

  // sensor readings of the shots (capture session json dropped with the
  // photos): priors for the model, each with its own error
  const capture = buildCaptureContext(captureItems);
  for (const photo of photos) {
    const readings = capture.byName.get(photo.name);
    if (readings) photo.capture = readings;
  }

  // current mosaic: the active image, unless the base map is still blank
  let mosaic = null;
  const record = await db.baseMaps.get(baseMap.id);
  const versions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMap.id).toArray()
  ).filter((v) => !v.deletedAt);
  const activeImage =
    (versions.find((v) => v.isActive) ?? versions[0])?.image ?? record?.image;
  if (activeImage?.fileName && !testIsWhitePageImage(activeImage)) {
    const stored = await readStoredFile(activeImage.fileName);
    if (stored) {
      const file = `donnees/mosaique.${stored.extension}`;
      zip.file(file, stored.blob, { compression: "STORE" });
      mosaic = {
        file,
        width: activeImage.imageSize?.width ?? null,
        height: activeImage.imageSize?.height ?? null,
      };
    }
  }

  const context = {
    kind: "ORTHOPHOTO",
    baseMap: {
      name: baseMap.name || "Orthophoto",
      mosaic,
      // assembled photos to take off the current mosaic
      ...(mosaic && removedPhotoNames.length > 0 && { removedPhotoNames }),
      // only meaningful while the frame of the mosaic is kept
      meterByPx: mosaic ? (record?.meterByPx ?? null) : null,
    },
    ...(capture.sessions.length > 0 && { captureSessions: capture.sessions }),
    photos,
    output: {
      zipEntries: [
        "orthophoto.json",
        "orthophotos/mosaique.png",
        "orthophotos/unitaires/<nom>.png",
      ],
      rootKeys: ["version", "orthophoto", "note"],
      photoNames: photos.map((p) => p.name),
      coordinates:
        "normalized [0..1] in the mosaic image, origin top-left, x right, y down",
      cornersOrder: ["topLeft", "topRight", "bottomRight", "bottomLeft"],
    },
  };

  zip.file("INSTRUCTIONS.md", buildInstructionsMarkdown(context));
  zip.file("contexte.json", JSON.stringify(context, null, 2));
  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
    streamFiles: true,
  });
  const fileName = `prompt-ia-orthophoto-${slugify(baseMap.name || "orthophoto")}.zip`;
  if (download) downloadBlob(blob, fileName);

  return {
    ok: true,
    fileName,
    sizeBytes: blob.size,
    photosCount: photos.length,
    captureCount: capture.byName.size,
    missing,
    blob,
  };
}

// Models often wrap everything in one top folder: drop it so the paths match
// the ones written in orthophoto.json.
export function getCommonRoot(paths) {
  if (!paths.length) return "";
  const first = paths[0].split("/");
  if (first.length < 2) return "";
  const root = `${first[0]}/`;
  return paths.every((p) => p.startsWith(root)) ? root : "";
}

/**
 * Reads the zip returned by the AI chat: `orthophoto.json` + the mosaic +
 * the unit orthophotos.
 *
 * @returns {Promise<{ok: true, data, summary, filesByPath: Map<string, File>}
 *   | {ok: false, error: string}>}
 */
export async function readOrthophotoResultZip(file, { baseMapId }) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch (e) {
    return { ok: false, error: `Zip illisible : ${e?.message ?? String(e)}` };
  }
  const zipFiles = Object.values(zip.files).filter(
    (f) => !f.dir && !isIgnoredPath(f.name)
  );
  const root = getCommonRoot(zipFiles.map((f) => normalizeZipPath(f.name)));
  const byPath = new Map(
    zipFiles.map((f) => [normalizeZipPath(f.name).slice(root.length), f])
  );

  const jsons = [...byPath.keys()].filter((p) => /\.json$/i.test(p));
  const jsonPath =
    jsons.find((p) => p.toLowerCase().endsWith("orthophoto.json")) ??
    jsons.find((p) => p.toLowerCase() !== "contexte.json") ??
    null;
  if (!jsonPath)
    return {
      ok: false,
      error: "Le zip ne contient pas de fichier orthophoto.json.",
    };

  let json;
  try {
    json = JSON.parse(await byPath.get(jsonPath).async("string"));
  } catch (e) {
    return { ok: false, error: `${jsonPath} invalide : ${e.message}` };
  }

  const orthophotos = await getOrthophotosOfBaseMap(baseMapId);
  const parsed = parseOrthophotoPromptOutput(json, {
    imagePaths: [...byPath.keys()].filter((p) => getImageType(p)),
    knownNames: orthophotos.map((o) => o.name),
  });
  if (!parsed.ok) return parsed;

  const filesByPath = new Map();
  const paths = [
    parsed.data.file,
    ...parsed.data.photos.map((p) => p.orthoFile),
  ];
  for (const path of paths) {
    if (filesByPath.has(path)) continue;
    const blob = await byPath.get(path).async("blob");
    filesByPath.set(
      path,
      new File([blob], path.split("/").pop(), { type: getImageType(path) })
    );
  }
  return { ...parsed, filesByPath };
}

// What the mosaic of a result does to a base map that already has one.
export const ORTHOPHOTO_RESULT_MODES = {
  // the active version takes the new image (its former file is dropped)
  REPLACE: "REPLACE",
  // a new active version; the former ones stay, inactive
  NEW_VERSION: "NEW_VERSION",
};

// "Version 1", "Version 2"… — first number not used by a version label.
function getNextMosaicVersionLabel(versions) {
  const used = new Set((versions ?? []).map((v) => v.label));
  for (let i = (versions?.length ?? 0) + 1; ; i++) {
    const label = `Version ${i}`;
    if (!used.has(label)) return label;
  }
}

// Mosaic versions of the base map (the blank page of an empty orthophoto
// base map left out), to offer « replace » vs « new version » before a
// result is applied.
// → { hasMosaic, activeLabel, nextLabel }
export async function getOrthophotoMosaicVersionsInfo(baseMapId) {
  const versions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
  )
    .filter((v) => !v.deletedAt && !testIsWhitePageImage(v.image))
    .sort((a, b) =>
      (a.fractionalIndex || "").localeCompare(b.fractionalIndex || "")
    );
  const active = versions.find((v) => v.isActive) ?? versions.at(-1) ?? null;
  return {
    hasMosaic: versions.length > 0,
    activeLabel: active?.label ?? null,
    nextLabel: getNextMosaicVersionLabel(versions),
  };
}

/**
 * Applies a parsed result (readOrthophotoResultZip) to the base map:
 * - the mosaic becomes its image — `mode` NEW_VERSION: a new active version
 *   named `versionLabel` ("Version N" by default); REPLACE: the image of the
 *   active version. The record frame (refWidth / refHeight) follows the
 *   mosaic, the blank page of an empty orthophoto base map is dropped;
 * - each returned photo gets its rectified image, station and corners.
 * Photos left out by the model stay pending.
 *
 * @returns {Promise<{updated: number, pending: string[], frameChanged: boolean,
 *   hadAnnotations: boolean, scaleKept: boolean, inactiveVersionIds: string[]}>}
 *   `inactiveVersionIds`: the former mosaics, kept as inactive versions —
 *   the caller hides them (baseMapEditor.hiddenVersionIds)
 */
export async function applyOrthophotoResultService({
  baseMapId,
  data,
  filesByPath,
  mode = ORTHOPHOTO_RESULT_MODES.NEW_VERSION,
  versionLabel = null,
}) {
  const record = await db.baseMaps.get(baseMapId);
  if (!record) throw new Error("Fond de plan introuvable.");
  const { projectId, listingId } = record;

  // 1. mosaic
  // The mosaic is the base map image: read at every page load and shipped
  // in the Krto zip. The PNG an AI returns weighs tens of MB — stored as a
  // JPEG (transparent areas in white), at the same pixel size.
  const mosaicFile = await compressImageFile(filesByPath.get(data.file), {
    type: "image/jpeg",
  });
  const versionId = nanoid();
  // unique per import: a replaced version must not reuse its file name
  const mosaicFileName = `version_${versionId}_${baseMapId}.${getExtension(mosaicFile.name) || "png"}`;
  const url = URL.createObjectURL(mosaicFile);
  let imageSize;
  try {
    imageSize = await getImageSizeAsync(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const image = {
    fileName: mosaicFileName,
    fileSize: mosaicFile.size,
    imageSize,
    thumbnail: await generateThumbnail(mosaicFile),
    isImage: true,
    fileType: "IMAGE",
    fileUpdatedAt: new Date().toISOString(),
  };
  const fileRecords = [
    {
      fileName: mosaicFileName,
      fileMime: mosaicFile.type || "image/png",
      srcFileName: mosaicFile.name,
      fileArrayBuffer: await mosaicFile.arrayBuffer(),
      fileType: "IMAGE",
      projectId,
      listingId,
      entityId: baseMapId,
      listingTable: "baseMaps",
    },
  ];

  const versions = (
    await db.baseMapVersions.where("baseMapId").equals(baseMapId).toArray()
  )
    .filter((v) => !v.deletedAt)
    .sort((a, b) =>
      (a.fractionalIndex || "").localeCompare(b.fractionalIndex || "")
    );
  const blankVersionIds = versions
    .filter((v) => testIsWhitePageImage(v.image))
    .map((v) => v.id);
  const keptVersions = versions.filter((v) => !blankVersionIds.includes(v.id));
  const lastIndex = versions.length
    ? versions[versions.length - 1].fractionalIndex || null
    : null;

  // REPLACE: the active mosaic version takes the new image; without one
  // (blank base map) a version is created anyway.
  const activeVersion =
    keptVersions.find((v) => v.isActive) ?? keptVersions.at(-1) ?? null;
  const replacedVersion =
    mode === ORTHOPHOTO_RESULT_MODES.REPLACE ? activeVersion : null;
  const label =
    (typeof versionLabel === "string" && versionLabel.trim()) ||
    getNextMosaicVersionLabel(keptVersions);

  const wasBlank =
    testIsWhitePageImage(record.image) || keptVersions.length === 0;
  const frameChanged =
    !wasBlank &&
    (record.refWidth !== imageSize.width ||
      record.refHeight !== imageSize.height);
  const hadAnnotations =
    (await db.annotations
      .where("baseMapId")
      .equals(baseMapId)
      .filter((a) => !a.deletedAt)
      .count()) > 0;
  // The scale of the record only survives an unchanged frame.
  const meterByPx =
    data.meterByPx ?? (wasBlank || frameChanged ? null : record.meterByPx);

  // 2. unit orthophotos
  const rows = await getOrthophotosOfBaseMap(baseMapId);
  const rowByName = new Map(rows.map((r) => [r.name, r]));
  const rowUpdates = [];
  // the photos this mosaic is made of, recorded on its version
  const usedOrthophotoIds = [];
  const obsoleteFileNames = [];
  if (replacedVersion?.image?.fileName)
    obsoleteFileNames.push(replacedVersion.image.fileName);
  for (const photo of data.photos) {
    const row = rowByName.get(photo.name);
    const rawOrthoFile = filesByPath.get(photo.orthoFile);
    if (!row || !rawOrthoFile) continue;
    // rectified images keep their transparency: WebP rather than PNG
    const orthoFile = await compressImageFile(rawOrthoFile, {
      type: "image/webp",
    });
    const ortho = await buildOrthophotoImageAsync({
      file: orthoFile,
      role: "ortho",
      orthophotoId: row.id,
      projectId,
      listingId,
      baseMapId,
    });
    fileRecords.push(ortho.fileRecord);
    if (row.orthoImage?.fileName)
      obsoleteFileNames.push(row.orthoImage.fileName);
    usedOrthophotoIds.push(row.id);
    rowUpdates.push({
      key: row.id,
      changes: {
        orthoImage: ortho.image,
        station: photo.station,
        corners: photo.corners,
      },
    });
  }

  await db.transaction(
    "rw",
    [db.files, db.baseMaps, db.baseMapVersions, db.orthophotos],
    async () => {
      await db.files.bulkPut(fileRecords);
      if (obsoleteFileNames.length > 0)
        await db.files.bulkDelete(obsoleteFileNames);
      if (blankVersionIds.length > 0)
        await db.baseMapVersions.bulkDelete(blankVersionIds);
      const toDeactivate = keptVersions.filter(
        (v) => v.isActive && v.id !== replacedVersion?.id
      );
      if (toDeactivate.length > 0)
        await db.baseMapVersions.bulkUpdate(
          toDeactivate.map((v) => ({
            key: v.id,
            changes: { isActive: false },
          }))
        );
      if (replacedVersion) {
        await db.baseMapVersions.update(replacedVersion.id, {
          image,
          isActive: true,
          transform: { x: 0, y: 0, rotation: 0, scale: 1 },
          orthophotoIds: usedOrthophotoIds,
        });
      } else {
        await db.baseMapVersions.put({
          id: versionId,
          baseMapId,
          projectId,
          listingId,
          label,
          fractionalIndex: generateKeyBetween(lastIndex, null),
          isActive: true,
          image,
          transform: { x: 0, y: 0, rotation: 0, scale: 1 },
          orthophotoIds: usedOrthophotoIds,
        });
      }
      await db.baseMaps.update(baseMapId, {
        image,
        whitePage: null,
        isOrthophoto: true,
        refWidth: imageSize.width,
        refHeight: imageSize.height,
        meterByPx,
      });
      if (rowUpdates.length > 0) await db.orthophotos.bulkUpdate(rowUpdates);
    }
  );

  const updatedNames = new Set(data.photos.map((p) => p.name));
  return {
    updated: rowUpdates.length,
    pending: rows
      .filter((r) => !updatedNames.has(r.name) && isPendingOrthophoto(r))
      .map((r) => r.name),
    frameChanged,
    hadAnnotations,
    scaleKept: meterByPx != null,
    inactiveVersionIds: keptVersions
      .filter((v) => v.id !== replacedVersion?.id)
      .map((v) => v.id),
    versionLabel: replacedVersion ? replacedVersion.label : label,
    replaced: Boolean(replacedVersion),
  };
}
