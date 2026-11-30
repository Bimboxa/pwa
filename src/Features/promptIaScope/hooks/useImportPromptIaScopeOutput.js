import { useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";
import JSZip from "jszip";

import { setToaster } from "Features/layout/layoutSlice";

import { withoutUndo } from "App/db/undoManager";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";
import useCreateListings from "Features/listings/hooks/useCreateListings";
import useImportPromptIaContent from "Features/promptIaProject/hooks/useImportPromptIaContent";
import useSelectedScope from "Features/scopes/hooks/useSelectedScope";

import loadSourcePdf from "Features/promptIa/services/loadSourcePdf";
import readPdfPageFrame from "Features/promptIa/services/readPdfPageFrame";

import getDefaultLocatedEntityModel from "Features/listings/utils/getDefaultLocatedEntityModel";
import { extractJsonText } from "Features/promptIa/utils/parsePromptIaOutput";
import {
  countPromptIaImportTasks,
  createImportCounts,
} from "Features/promptIaProject/utils/promptIaImportTasks";
import { RESULT_JSON_FILE } from "../utils/buildPromptIaScopeInstructions";
import preparePromptIaScopeOutput from "../utils/preparePromptIaScopeOutput";

const errorMessage = (e) => e?.message ?? String(e);

const isZip = (file) =>
  /\.zip$/i.test(file?.name ?? "") || /zip/i.test(file?.type ?? "");

// `projet.json` of the answer zip, or its shallowest .json.
async function readZipJsonText(file) {
  const zip = await JSZip.loadAsync(file);
  const paths = Object.values(zip.files)
    .filter((f) => !f.dir && !/(^|\/)(__MACOSX\/|\.)/.test(f.name))
    .map((f) => f.name)
    .filter((name) => /\.json$/i.test(name))
    .sort((a, b) => a.split("/").length - b.split("/").length);
  const path =
    paths.find((p) => p.split("/").pop().toLowerCase() === RESULT_JSON_FILE) ??
    paths[0];
  if (!path) throw new Error(`Le zip ne contient pas de ${RESULT_JSON_FILE}.`);
  return zip.files[path].async("string");
}

/**
 * Result side of the « Prompt IA » tool of the SCOPE module: reads the answer
 * of the AI chat (JSON pasted, `.json` file or zip holding `projet.json`),
 * then imports it into the SELECTED Krto — new annotation listings with their
 * templates and annotations on the existing base maps, business-object
 * listings (quantities…) linked to the templates, issues.
 *
 * Nothing is written before `run`. Existing listings, annotations and base
 * maps are never modified.
 *
 * @param {Object} params
 * @param {Array<Object>} params.baseMaps - BaseMap instances the annotations
 *   may target (the ones sent in the zip)
 * @param {string[]} params.businessObjectListingTypes - types whose module is
 *   active in the scope
 * @param {boolean} params.issuesEnabled - « Points » module active
 */
export default function useImportPromptIaScopeOutput({
  baseMaps,
  businessObjectListingTypes,
  issuesEnabled,
}) {
  const dispatch = useDispatch();

  // data

  const appConfig = useAppConfig();
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const { value: scope } = useSelectedScope();
  const createListings = useCreateListings();
  const { importScopeContent } = useImportPromptIaContent();

  // state

  const [prepared, setPrepared] = useState(null);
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

  // handlers

  /** @param {string|File} source - pasted text, .json / .txt file or zip */
  async function read(source) {
    setError(null);
    setResult(null);
    setPrepared(null);
    if (!source || (typeof source === "string" && !source.trim())) return null;
    if (!scope?.id) {
      setError("Aucun Krto sélectionné.");
      return null;
    }
    setReading(true);
    try {
      const text =
        typeof source === "string"
          ? source
          : isZip(source)
            ? await readZipJsonText(source)
            : await source.text();
      const extracted = extractJsonText(text);
      if (!extracted.ok) {
        setError(extracted.error ?? "Aucun JSON à lire.");
        return null;
      }
      const next = preparePromptIaScopeOutput(extracted.json, {
        existingBaseMapIds: (baseMaps ?? []).map((b) => b.id),
        scope: { id: scope.id, name: scope.name },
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

    const { data, scope: parsedScope } = prepared;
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
        const newListings = parsedScope.listings.map((listing) => ({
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

        const targets = await resolveTargets({
          parsedScope,
          coordinateSpace: data.coordinateSpace,
          errors,
        });
        // the scope itself counts one task (it exists already)
        tick(scope.name);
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
      });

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
              : `Import terminé : ${counts.listings} liste(s), ${counts.annotations} annotation(s), ${counts.businessObjects} article(s)`,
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
    reading,
    running,
    progress,
    error,
    result,
  };
}
