import db from "App/db/db";

import buildBaseMapFavoriteSnapshot from "Features/baseMapFavorites/services/buildBaseMapFavoriteSnapshot";

import { saveDrawnTitleBlockContent } from "./drawnTitleBlocksDb";
import {
  TEXT_CONTENT_FREE,
  getTextContentType,
} from "../constants/titleBlockContent";

function arrayBufferToDataUrl(buffer, mime) {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mime || "image/png"};base64,${btoa(binary)}`;
}

// Plain, storable copy of a resolved annotation (no file object, no function,
// no session blob url).
function toPlainAnnotation(annotation) {
  const copy = { ...annotation };
  if (copy.image) {
    copy.image = { ...copy.image };
    delete copy.image.file;
    delete copy.image.imageUrlClient;
  }
  try {
    return JSON.parse(JSON.stringify(copy));
  } catch {
    return null;
  }
}

/**
 * Saves the annotations drawn on a base map as the content of a drawn title
 * block (Export tool of the title block editor project):
 * - `snapshot`: the raw rows (base map, listings, templates, annotations,
 *   points, image files), re-opened by the editor project;
 * - `render`: the RESOLVED annotations (pixel space of the sheet image, as
 *   useAnnotationsV2 returns them) drawn on the documents, each text tagged
 *   with its content (`titleBlockContent`), and the list of free fields.
 *
 * Texts without a template are fixed; texts of a template follow the
 * « Contenu » of the template, « Libre » making them a field keyed by the
 * template name (texts of the same template share one value).
 *
 * @param {Object} params
 * @param {string} params.titleBlockId
 * @param {string} params.baseMapId
 * @param {string} [params.scopeId]
 * @param {Object[]} params.annotations - resolved annotations of the base map
 * @returns {Promise<{annotationsCount, fieldsCount}|null>}
 */
export default async function saveDrawnTitleBlockFromBaseMapService({
  titleBlockId,
  baseMapId,
  scopeId = null,
  annotations,
}) {
  if (!titleBlockId || !baseMapId) return null;

  const annotationIds = (annotations ?? []).map((a) => a.id);
  const snapshot = await buildBaseMapFavoriteSnapshot({
    baseMapId,
    scopeId,
    visibleAnnotationIds: annotationIds,
  });
  if (!snapshot?.baseMap) return null;

  // image files of the IMAGE annotations (logo…)
  const imageFileNames = [
    ...new Set(
      snapshot.annotations.map((a) => a.image?.fileName).filter(Boolean)
    ),
  ];
  const annotationFiles = (await db.files.bulkGet(imageFileNames)).filter(
    Boolean
  );
  snapshot.annotationFiles = annotationFiles;
  const dataUrlByFileName = {};
  annotationFiles.forEach((file) => {
    if (file.fileArrayBuffer)
      dataUrlByFileName[file.fileName] = arrayBufferToDataUrl(
        file.fileArrayBuffer,
        file.fileMime
      );
  });

  const keptIds = new Set(snapshot.annotations.map((a) => a.id));
  const templatesById = {};
  snapshot.annotationTemplates.forEach((t) => (templatesById[t.id] = t));

  const fieldsByKey = {};
  const renderAnnotations = [];
  (annotations ?? []).forEach((annotation) => {
    if (!keptIds.has(annotation.id)) return;
    const plain = toPlainAnnotation(annotation);
    if (!plain) return;

    if (plain.image?.fileName) {
      const dataUrl = dataUrlByFileName[plain.image.fileName];
      if (dataUrl) plain.image.imageUrlClient = dataUrl;
    }

    if (plain.type === "FREE_TEXT") {
      const template = templatesById[annotation.annotationTemplateId];
      if (template) {
        const type = getTextContentType(template.textContentType);
        const content = { type };
        if (type === TEXT_CONTENT_FREE) {
          const label = template.label?.trim() || "Texte";
          content.fieldKey = label;
          if (!fieldsByKey[label])
            fieldsByKey[label] = {
              key: label,
              label,
              defaultValue: plain.textContent ?? "",
            };
        } else if (template.textContentKey) {
          content.key = template.textContentKey;
        }
        plain.titleBlockContent = content;
      }
    }
    renderAnnotations.push(plain);
  });

  const baseMap = snapshot.baseMap;
  const imageSize = {
    width: baseMap.refWidth ?? baseMap.image?.imageSize?.width,
    height: baseMap.refHeight ?? baseMap.image?.imageSize?.height,
  };
  if (!(imageSize.width > 0) || !(imageSize.height > 0)) return null;

  const render = {
    imageSize,
    meterByPx: baseMap.meterByPx ?? null,
    annotations: renderAnnotations,
    fields: Object.values(fieldsByKey),
  };

  await saveDrawnTitleBlockContent({ id: titleBlockId, snapshot, render });

  return {
    annotationsCount: renderAnnotations.length,
    fieldsCount: render.fields.length,
  };
}
