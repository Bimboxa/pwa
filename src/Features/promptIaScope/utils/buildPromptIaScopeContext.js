// contexte.json of the « Prompt IA » zip of an EXISTING Krto: its base maps
// (real ids — the answer points at them) and how they sit in space, the
// listings it already has with what is drawn in them (the answer may
// continue them), the attached files, what is asked and how to answer.
//
// Pure: relative imports only, so it runs under `node --test`.

import getScopeWording from "Features/scopes/utils/getScopeWording";
import {
  RESULT_JSON_FILE,
  RESULT_ZIP_FILE,
} from "./buildPromptIaScopeInstructions.js";

// No IMAGE here: its base64 assets do not fit a pasted answer.
export const SCOPE_ANNOTATION_TYPES = [
  "POLYLINE",
  "POLYGON",
  "STRIP",
  "COTE",
  "FREE_TEXT",
];

// Fields of an existing annotation the answer may correct.
export const ANNOTATION_UPDATE_KEYS = ["height", "offsetZ", "label"];

const round4 = (v) => Math.round(v * 10000) / 10000;

// PDF points per centimetre of the real plan: width of the crop in points
// (rotated view × crop ratio) over the width of the plan.
function getPointsPerCm(source, widthMeters) {
  const view = source?.page?.view;
  if (!widthMeters || !Array.isArray(view) || view.length !== 4) return null;
  const w = view[2] - view[0];
  const h = view[3] - view[1];
  const rotatedWidth = [90, 270].includes(source.rotation) ? h : w;
  const b = source.bboxInRatio ?? { x1: 0, x2: 1 };
  const cropWidth = (b.x2 - b.x1) * rotatedWidth;
  return cropWidth > 0 ? round4(cropWidth / (widthMeters * 100)) : null;
}

function describeBaseMap(baseMap) {
  const { image, refSize, meterByPx, source, geometry } = baseMap;
  const widthMeters =
    meterByPx > 0 && refSize?.width
      ? Math.round(meterByPx * refSize.width * 1000) / 1000
      : null;
  return {
    id: baseMap.id,
    name: baseMap.name ?? null,
    folder: baseMap.folder ?? null,
    image: { file: image.file, width: image.width, height: image.height },
    // place in space: HORIZONTAL (plan view, `altitude` of its plane in m)
    // or VERTICAL (elevation / section: altitudes of the top and bottom rows
    // of the image, `traces` on the plan views it crosses)
    ...(geometry
      ? {
          orientation: geometry.orientation,
          ...(geometry.orientation === "VERTICAL"
            ? {
                altitudeTop: geometry.altitudeTop ?? null,
                altitudeBottom: geometry.altitudeBottom ?? null,
                traces: geometry.traces ?? [],
              }
            : { altitude: geometry.altitude ?? null }),
          // parts of the picture shifted along the normal of the base map
          // (metres), rings normalized in [0, 1]
          ...(geometry.offsetZones?.length
            ? { offsetZones: geometry.offsetZones }
            : {}),
        }
      : {}),
    widthMeters,
    meterByPx: meterByPx > 0 ? meterByPx : null,
    // pixels of the PNG per centimetre of the real plan
    pixelsPerCm: widthMeters ? round4(image.width / (widthMeters * 100)) : null,
    // crops of the picture at full resolution; `frame` = normalized [0, 1]
    // frame of the crop in the base map
    ...(baseMap.zooms?.length
      ? {
          zooms: baseMap.zooms.map((zoom) => ({
            file: zoom.file,
            row: zoom.row,
            col: zoom.col,
            width: zoom.width,
            height: zoom.height,
            frame: zoom.frame,
          })),
        }
      : {}),
    source: source
      ? {
          file: source.file,
          pageNumber: source.pageNumber,
          // page of the original document (the file holds that page alone)
          sourcePageNumber: source.sourcePageNumber ?? source.pageNumber,
          rotation: source.rotation,
          bboxInRatio: source.bboxInRatio,
          page: source.page,
          pointsPerCm: getPointsPerCm(source, widthMeters),
        }
      : null,
  };
}

/**
 * @param {Object} params
 * @param {{name?: string, clientRef?: string}} params.project
 * @param {string} params.scopeName
 * @param {string} [params.description] - the request, in the user's words
 * @param {{annotations: boolean, businessObjectListingTypes: string[], issues: boolean}} params.requested
 * @param {"zip"|"json"} params.format - how the model must answer
 * @param {Array<Object>} params.baseMaps - {id, name, folder, image: {file,
 *   width, height}, refSize, meterByPx, source: {file, pageNumber,
 *   sourcePageNumber, rotation, bboxInRatio, page} | null, zooms?: [{file,
 *   row, col, width, height, frame: {x0, y0, x1, y1}}], geometry?: {orientation,
 *   altitude | altitudeTop + altitudeBottom + traces, offsetZones}}
 * @param {Array<{id?: string, name: string, templates: Object[], annotations?:
 *   Object[], annotationsTotal?: number}>} [params.existingListings]
 * @param {Array<Object>} [params.attachments] - {name, file, mime, byteSize,
 *   pageCount?, pages?, csvs?}
 * @returns {Object}
 */
export default function buildPromptIaScopeContext({
  project,
  scopeName,
  description = "",
  requested,
  format = "zip",
  baseMaps = [],
  existingListings = [],
  attachments = [],
}) {
  const hasObjects = requested.businessObjectListingTypes.length > 0;
  // pdf_user_space needs the PDF page of EVERY base map: one value of
  // coordinateSpace for the whole answer
  const allHavePdf = baseMaps.length > 0 && baseMaps.every((b) => b.source);

  return {
    app: getScopeWording().appName,
    kind: "EXISTING_SCOPE",
    generatedAt: new Date().toISOString(),
    project: {
      name: project?.name ?? null,
      clientRef: project?.clientRef ?? null,
    },
    scope: { name: scopeName },
    description: description.trim(),
    requested: {
      annotations: Boolean(requested.annotations),
      businessObjectListingTypes: [...requested.businessObjectListingTypes],
      issues: Boolean(requested.issues),
    },
    baseMaps: baseMaps.map(describeBaseMap),
    existingListings: existingListings.map((listing) => ({
      // to copy in `existingListingId` of a listing that continues this one
      ...(listing.id ? { id: listing.id } : {}),
      name: listing.name ?? null,
      templates: listing.templates ?? [],
      // what is drawn already (image space, normalized) — never to redraw
      annotations: listing.annotations ?? [],
      annotationsTotal:
        listing.annotationsTotal ?? listing.annotations?.length ?? 0,
    })),
    attachments: attachments.map((a) => ({
      name: a.name,
      file: a.file,
      mime: a.mime ?? null,
      byteSize: a.byteSize ?? null,
      ...(a.pageCount ? { pageCount: a.pageCount, pages: a.pages ?? [] } : {}),
      ...(a.csvs?.length ? { csvs: a.csvs } : {}),
    })),
    output: {
      format: format === "json" ? "json" : "zip",
      resultJson: RESULT_JSON_FILE,
      resultFile: RESULT_ZIP_FILE,
      singleLine: format === "json",
      rootKeys: ["version", "coordinateSpace", "scopes", "note"],
      scopeKeys: [
        "name",
        ...(requested.annotations ? ["listings"] : []),
        ...(hasObjects ? ["businessObjectListings"] : []),
        ...(requested.issues ? ["issues"] : []),
      ],
      scopesCount: 1,
      // a listing of the answer continues an existing one with this key
      ...(requested.annotations && existingListings.some((l) => l.id)
        ? {
            existingListingKey: "existingListingId",
            // corrections of existing annotations: key of a continued
            // listing, and the fields it may change
            annotationUpdatesKey: "annotationUpdates",
            annotationUpdateKeys: [...ANNOTATION_UPDATE_KEYS],
          }
        : {}),
      coordinateSpaces: allHavePdf ? ["image", "pdf_user_space"] : ["image"],
      annotationTypes: requested.annotations ? SCOPE_ANNOTATION_TYPES : [],
      businessObjectListingTypes: [...requested.businessObjectListingTypes],
      ...(hasObjects && requested.annotations
        ? { businessObjectLinkKeys: ["annotationTemplateIds", "annotationIds"] }
        : {}),
      ...(hasObjects && requested.issues ? { qtyGapThreshold: 0.05 } : {}),
    },
  };
}
