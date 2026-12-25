import { useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";
import JSZip from "jszip";
import { generateKeyBetween } from "fractional-indexing";

import getScopeWording from "Features/scopes/utils/getScopeWording";
import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import {
  setSelectedBaseMapsListingId,
  setSelectedMainBaseMapId,
} from "Features/mapEditor/mapEditorSlice";

import { withoutUndo } from "App/db/undoManager";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useDisabledBaseMapListingIds from "Features/baseMapEditor/hooks/useDisabledBaseMapListingIds";
import useDefaultBaseMapsListingProps from "Features/baseMaps/hooks/useDefaultBaseMapsListingProps";
import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import useCreateListings from "Features/listings/hooks/useCreateListings";
import useImportPromptIaContent from "Features/promptIaProject/hooks/useImportPromptIaContent";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";

import loadSourcePdf from "Features/promptIa/services/loadSourcePdf";
import readPdfPageFrame from "Features/promptIa/services/readPdfPageFrame";
import readPromptIaProjectOutputZip from "Features/promptIaProject/services/readPromptIaProjectOutputZip";
import applyPromptIaAnnotationUpdatesService from "../services/applyPromptIaAnnotationUpdatesService";

import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import { extractJsonText } from "Features/promptIa/utils/parsePromptIaOutput";
import {
  countPromptIaImportTasks,
  createImportCounts,
} from "Features/promptIaProject/utils/promptIaImportTasks";
import { RESULT_JSON_FILE } from "../utils/buildPromptIaScopeInstructions";
import { GENERIC_BASE_MAP_LISTING_NAME } from "Features/scopeCreator/utils/genericBaseMapListing";
import applyPromptIaImportOptions, {
  getBaseMapsWithoutAnnotations,
} from "../utils/filterPromptIaBaseMaps";
import preparePromptIaScopeOutput, {
  preparePromptIaScopeCreationOutput,
} from "../utils/preparePromptIaScopeOutput";

const errorMessage = (e) => e?.message ?? String(e);

const isZip = (file) =>
  /\.zip$/i.test(file?.name ?? "") || /zip/i.test(file?.type ?? "");

// `projet.json` of the answer zip, or its shallowest .json. `hasPlanFiles`:
// the zip also carries PDFs / images — an answer that creates its base maps.
async function readZipJson(file) {
  const zip = await JSZip.loadAsync(file);
  const names = Object.values(zip.files)
    .filter((f) => !f.dir && !/(^|\/)(__MACOSX\/|\.)/.test(f.name))
    .map((f) => f.name);
  const paths = names
    .filter((name) => /\.json$/i.test(name))
    .sort((a, b) => a.split("/").length - b.split("/").length);
  const path =
    paths.find((p) => p.split("/").pop().toLowerCase() === RESULT_JSON_FILE) ??
    paths[0];
  if (!path) throw new Error(`Le zip ne contient pas de ${RESULT_JSON_FILE}.`);
  return {
    text: await zip.files[path].async("string"),
    hasPlanFiles: names.some((name) => /\.(pdf|png|jpe?g)$/i.test(name)),
  };
}

const hasBaseMaps = (json) =>
  Array.isArray(json?.baseMaps) && json.baseMaps.length > 0;

/**
 * Result side of the « Prompt IA » tool of the SCOPE module: reads the answer
 * of the AI chat (JSON pasted, `.json` file or zip holding `projet.json`),
 * then imports it into the SELECTED Krto — new annotation listings with their
 * templates and annotations on the existing base maps, business-object
 * listings (quantities…) linked to the templates, issues. A listing of the
 * answer may CONTINUE one of `existingListings` (`existingListingId`): its
 * annotations are added to that listing, on its templates or on new ones,
 * and its `annotationUpdates` CORRECT annotations of that listing (height,
 * offsetZ, label — nothing re-created, one undo step).
 *
 * A zip that also brings its plans (`projet.json` with `baseMaps` + the PDFs:
 * the answer for an EMPTY Krto) first creates those base maps, in a folder
 * shown in the Krto.
 *
 * Nothing is written before `run`. Existing templates and base maps are
 * never modified; existing annotations only through `annotationUpdates`.
 *
 * @param {Object} params
 * @param {Array<Object>} params.baseMaps - BaseMap instances the annotations
 *   may target (the ones sent in the zip)
 * @param {Array<{id: string, name: string, templates: Object[]}>} [params.existingListings]
 *   annotation listings of the Krto the answer may continue (the ones sent
 *   in the zip)
 * @param {string[]} params.businessObjectListingTypes - types whose module is
 *   active in the scope
 * @param {boolean} params.issuesEnabled - « Points » module active
 */
export default function useImportPromptIaScopeOutput({
  baseMaps,
  existingListings,
  businessObjectListingTypes,
  issuesEnabled,
}) {
  const dispatch = useDispatch();

  // data

  const appConfig = useAppConfig();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const { value: scope } = useSelectedScope();
  const createListings = useCreateListings();
  // folders shown in the scope
  const folders = useProjectBaseMapListings();
  const { disabledListingIds } = useDisabledBaseMapListingIds();
  const defaultBaseMapsListingProps = useDefaultBaseMapsListingProps();
  const { importProjectContent, importScopeContent } =
    useImportPromptIaContent();

  // state

  const [prepared, setPrepared] = useState(null);
  // import options, kept from one answer to the next
  const [options, setOptions] = useState({
    skipBaseMapsWithoutAnnotations: false,
  });
  const [reading, setReading] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, step: "" });
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const runningRef = useRef(false);

  // helpers

  // → Map(base map id → { record, frame, page }) for the base maps the
  // annotations target. `frame` / `page` only matter in pdf_user_space.
  async function resolveTargets({ parsedScope, coordinateSpace, errors }) {
    const baseMapById = new Map((baseMaps ?? []).map((b) => [b.id, b]));
    const usedIds = new Set(
      parsedScope.listings.flatMap((l) => l.annotations.map((a) => a.baseMapId))
    );
    const targets = new Map();
    for (const id of usedIds) {
      const baseMap = baseMapById.get(id);
      if (!baseMap) continue;
      const imageSize = baseMap.getImageSize();
      const record = {
        id: baseMap.id,
        name: baseMap.name,
        image: { imageSize },
        meterByPx: baseMap.getMeterByPx() ?? null,
      };
      if (coordinateSpace !== "pdf_user_space") {
        targets.set(id, { record, frame: null, page: null });
        continue;
      }
      try {
        const pdf = await loadSourcePdf({ baseMap, projectId });
        if (!pdf.file) throw new Error(pdf.reason);
        const page = await readPdfPageFrame(pdf.file, pdf.frame.pageNumber);
        targets.set(id, { record, frame: pdf.frame, page });
      } catch (e) {
        // not in the map: its annotations are counted as skipped
        errors.push(
          `Fond de plan « ${baseMap.name} » : coordonnées PDF impossibles à convertir (${errorMessage(e)}).`
        );
      }
    }
    return targets;
  }

  // A folder shown in the Krto for the plans the answer creates (and a
  // vertical one for its elevations), created when missing.
  // → id of the folder of the plan views
  async function ensureBaseMapFolders(data) {
    const existing = folders ?? [];
    const missing = [];
    let planFolder = existing.find((l) => !l.verticalBaseMaps);
    if (!planFolder)
      missing.push({
        ...defaultBaseMapsListingProps,
        name: GENERIC_BASE_MAP_LISTING_NAME,
        projectId,
        canCreateItem: true,
      });
    if (
      data.baseMaps.some((b) => b.listing === "ELEVATION") &&
      !existing.some((l) => l.verticalBaseMaps)
    )
      missing.push({
        ...defaultBaseMapsListingProps,
        // same name as the project's default vertical listing
        name: "Coupes & élévations",
        verticalBaseMaps: true,
        projectId,
        canCreateItem: true,
      });
    if (missing.length > 0) {
      let rank =
        existing
          .map((l) => l.rank)
          .filter(Boolean)
          .sort()
          .pop() ?? null;
      const created = await createListings({
        listings: missing.map((l) => {
          rank = generateKeyBetween(rank, null);
          return { ...l, rank };
        }),
        scope,
      });
      planFolder =
        planFolder ?? (created ?? []).find((l) => !l.verticalBaseMaps);
    }
    return planFolder?.id ?? null;
  }

  // handlers

  /** @param {string|File} source - pasted text, .json / .txt file or zip */
  async function read(source) {
    setError(null);
    setResult(null);
    setPrepared(null);
    if (!source || (typeof source === "string" && !source.trim())) return null;
    if (!scope?.id) {
      setError(`Sélectionnez ${getScopeWording().a}.`);
      return null;
    }
    setReading(true);
    try {
      const fromZip = typeof source !== "string" && isZip(source);
      const zipped = fromZip ? await readZipJson(source) : null;
      const text =
        typeof source === "string"
          ? source
          : (zipped?.text ?? (await source.text()));
      const extracted = extractJsonText(text);
      if (!extracted.ok) {
        setError(extracted.error ?? "Aucun JSON à lire.");
        return null;
      }

      // the answer creates its base maps: the whole zip is needed
      if (hasBaseMaps(extracted.json) && zipped?.hasPlanFiles) {
        const output = await readPromptIaProjectOutputZip(source);
        if (!output.ok) {
          setError(output.error);
          return null;
        }
        const created = preparePromptIaScopeCreationOutput(output.data, {
          scope: { id: scope.id, name: scope.name },
          businessObjectListingTypes,
          issuesEnabled,
        });
        if (!created.ok) {
          setError(created.error);
          return null;
        }
        const next = {
          ...created,
          files: {
            pdfFilesByPath: output.pdfFilesByPath,
            orthophotoFilesByPath: output.orthophotoFilesByPath,
            referenceImageFile: output.referenceImageFile,
            documentFilesByPath: output.documentFilesByPath,
          },
        };
        setPrepared(next);
        return next;
      }
      if (hasBaseMaps(extracted.json) && (baseMaps ?? []).length === 0) {
        setError(
          "Cette réponse crée des fonds de plan : déposez le zip complet renvoyé par l'IA (projet.json + PDF des plans)."
        );
        return null;
      }

      const next = preparePromptIaScopeOutput(extracted.json, {
        existingBaseMapIds: (baseMaps ?? []).map((b) => b.id),
        scope: { id: scope.id, name: scope.name },
        existingListings: existingListings ?? [],
        businessObjectListingTypes,
        issuesEnabled,
        newId: nanoid,
      });
      if (!next.ok) {
        setError(next.error);
        return null;
      }
      setPrepared(next);
      return next;
    } catch (e) {
      console.error("[promptIaScope] read failed", e);
      setError(`Lecture impossible : ${errorMessage(e)}`);
      return null;
    } finally {
      setReading(false);
    }
  }

  async function run() {
    if (!prepared || !scope?.id || runningRef.current) return null;
    runningRef.current = true;
    setRunning(true);
    setError(null);

    const { scope: parsedScope, files } = prepared;
    const data = files
      ? applyPromptIaImportOptions(prepared.data, parsedScope, options)
      : prepared.data;
    const scopeData = { ...data, scopes: [parsedScope] };
    // + 1: the annotation listings
    const total = 1 + countPromptIaImportTasks(scopeData);
    let done = 0;
    const tick = (step) => {
      done = Math.min(done + 1, total);
      setProgress({ done, total, step });
    };
    setProgress({ done: 0, total, step: "Listes" });

    const errors = [...prepared.warnings];
    const counts = createImportCounts();

    try {
      await withoutUndo(async () => {
        const entityModel = getDefaultLocatedEntityModel(appConfig);
        // (a continued listing exists already)
        const newListings = parsedScope.listings
          .filter((listing) => !listing.isExisting)
          .map((listing) => ({
            id: listing.id,
            name: listing.name,
            projectId,
            canCreateItem: true,
            table: entityModel?.defaultTable ?? "entities",
            ...(entityModel && {
              entityModel,
              entityModelKey: entityModel.key,
            }),
          }));
        if (newListings.length)
          await createListings({ listings: newListings, scope });
        counts.listings = newListings.length;
        tick("Listes");

        // the scope itself counts one task (it exists already)
        tick(scope.name);

        if (!files) {
          const targets = await resolveTargets({
            parsedScope,
            coordinateSpace: data.coordinateSpace,
            errors,
          });
          await importScopeContent({
            scope: parsedScope,
            projectId,
            data: scopeData,
            baseMaps: targets,
            documents: new Map(),
            tick,
            errors,
            counts,
            createQtyGapIssues: issuesEnabled,
          });
          return;
        }

        // the answer brings its plans: base maps first, in a shown folder
        const planFolderId = await ensureBaseMapFolders(data);
        const {
          baseMaps: created,
          documents,
          destroy,
        } = await importProjectContent({
          projectId,
          data: scopeData,
          ...files,
          hiddenListingIds: disabledListingIds,
          tick,
          errors,
          counts,
        });
        try {
          await importScopeContent({
            scope: parsedScope,
            projectId,
            data: scopeData,
            baseMaps: created,
            documents,
            tick,
            errors,
            counts,
            createQtyGapIssues: issuesEnabled,
          });
        } finally {
          destroy();
        }
        // land on the first plan view of the answer
        const first =
          data.baseMaps.find(
            (b) => b.listing !== "ELEVATION" && created.has(b.id)
          ) ?? data.baseMaps.find((b) => created.has(b.id));
        const firstBaseMapId = first
          ? (created.get(first.id)?.record?.id ?? null)
          : null;
        if (planFolderId) dispatch(setSelectedBaseMapsListingId(planFolderId));
        if (firstBaseMapId) dispatch(setSelectedMainBaseMapId(firstBaseMapId));
      });

      // corrections of existing annotations: out of `withoutUndo`, so that
      // one Ctrl+Z gives the previous values back
      counts.updatedAnnotations = await applyPromptIaAnnotationUpdatesService({
        listings: parsedScope.listings,
        errors,
      });
      if (counts.updatedAnnotations > 0) dispatch(triggerAnnotationsUpdate());

      if (errors.length > 0)
        console.warn("[promptIaScope] import warnings", errors);
      const summary = { counts, errors };
      setResult(summary);
      setPrepared(null);
      dispatch(
        setToaster({
          message:
            errors.length > 0
              ? `Import terminé avec ${errors.length} avertissement(s) — ${errors[0]}${
                  errors.length > 1 ? " (…)" : ""
                }`
              : `Import terminé : ${
                  counts.baseMaps > 0
                    ? `${counts.baseMaps} fond(s) de plan, `
                    : ""
                }${counts.listings} liste(s), ${counts.annotations} annotation(s)${
                  counts.updatedAnnotations > 0
                    ? `, ${counts.updatedAnnotations} annotation(s) corrigée(s)`
                    : ""
                }, ${counts.businessObjects} article(s)`,
          severity: errors.length > 0 ? "warning" : "success",
        })
      );
      return summary;
    } catch (e) {
      console.error("[promptIaScope] import failed", e);
      setError(`Import interrompu : ${errorMessage(e)}`);
      return null;
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  function setOption(key, value) {
    setOptions((current) => ({ ...current, [key]: value }));
  }

  function reset() {
    setPrepared(null);
    setError(null);
    setResult(null);
  }

  return {
    read,
    run,
    reset,
    prepared,
    options,
    setOption,
    // an answer creating its base maps: how many carry no annotation
    baseMapsCount: prepared?.files ? prepared.data.baseMaps.length : 0,
    baseMapsWithoutAnnotationsCount: prepared?.files
      ? getBaseMapsWithoutAnnotations(prepared.data, prepared.scope).length
      : 0,
    reading,
    running,
    progress,
    error,
    result,
  };
}
