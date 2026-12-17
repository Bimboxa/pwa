import { useEffect, useMemo, useState } from "react";

import useColorPalettes from "Features/colors/hooks/useColorPalettes";

import db from "App/db/db";

import {
  getQuickTextCodeForTemplate,
  getQuickTextCodeForTool,
  getQuickTextLineToolKeys,
  resolveQuickTextLineTool,
} from "../constants/quickTextShapeCodes";

import buildAnnotationTemplatesQuickTextDiff from "../utils/buildAnnotationTemplatesQuickTextDiff";
import parseAnnotationTemplatesQuickText from "../utils/parseAnnotationTemplatesQuickText";
import reconcileQuickTextColors from "../utils/reconcileQuickTextColors";
import serializeAnnotationTemplatesToQuickText from "../utils/serializeAnnotationTemplatesToQuickText";
import sortAnnotationTemplatesByOrder from "../utils/sortAnnotationTemplatesByOrder";

const EMPTY_SNAPSHOT = { templates: [], groups: [], refToId: {} };

// State of the « Saisie rapide » tab of the « Nouveau gabarit » dialog: the
// text, the colour and the default tool of each line, and the diff with the
// listing.
//
// A tool picked on a line is attached to the line key, like its colour
// (reconcileQuickTextColors); the lines left untouched have none and follow
// their code / their template (resolveQuickTextLineTool).
//
// The text is generated once per listing, when the tab is first shown
// (`enabled`): the `[n]` references point to the templates of that snapshot,
// so they stay valid whatever happens to the listing meanwhile.
export default function useAnnotationTemplatesQuickText({
  listingId,
  enabled,
}) {
  // data

  const palettes = useColorPalettes();
  const palette = (
    palettes.find((p) => p.key === "brand") ??
    palettes.find((p) => p.key === "spectre")
  )?.colors;

  // state

  // loadedKey: listing the text was generated for (undefined = not yet)
  const [loadedKey, setLoadedKey] = useState();
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [draft, setDraft] = useState({
    text: "",
    lineKeys: [],
    colorByKey: {},
    toolByKey: {},
  });

  const listingKey = listingId ?? "";
  const ready = loadedKey === listingKey;

  // effects

  useEffect(() => {
    if (!enabled || ready) return;
    let cancelled = false;

    (async () => {
      let templates = [];
      let groups = [];
      if (listingId) {
        const [rows, listing] = await Promise.all([
          db.annotationTemplates.where("listingId").equals(listingId).toArray(),
          db.listings.get(listingId),
        ]);
        templates = sortAnnotationTemplatesByOrder(
          rows.filter((t) => !t.deletedAt)
        );
        groups = listing?.annotationTemplateGroups ?? [];
      }
      if (cancelled) return;

      const { text, refToId, colorByRef } =
        serializeAnnotationTemplatesToQuickText(templates, groups);
      const colorByKey = {};
      Object.entries(colorByRef).forEach(
        ([ref, color]) => (colorByKey[`#${ref}`] = color)
      );

      setSnapshot({ templates, groups, refToId });
      setDraft({
        text,
        ...reconcileQuickTextColors({
          text,
          lines: parseAnnotationTemplatesQuickText(text),
          colorByKey,
          palette,
        }),
        toolByKey: {},
      });
      setLoadedKey(listingKey);
    })();

    return () => {
      cancelled = true;
    };
    // palette: only read to colour the lines, not a reason to load again
  }, [enabled, ready, listingId, listingKey]);

  // helpers

  const lines = useMemo(
    () => parseAnnotationTemplatesQuickText(draft.text),
    [draft.text]
  );

  const lineColors = useMemo(
    () => draft.lineKeys.map((key) => (key && draft.colorByKey[key]) || null),
    [draft.lineKeys, draft.colorByKey]
  );

  const templateById = useMemo(
    () => new Map(snapshot.templates.map((t) => [t.id, t])),
    [snapshot.templates]
  );

  // per line: the tools offered (null = no toggle) and the current one
  const lineToolKeys = useMemo(
    () =>
      lines.map((line) => {
        const target = getLineToolTarget(line, templateById, snapshot.refToId);
        return target ? getQuickTextLineToolKeys(target) : null;
      }),
    [lines, templateById, snapshot.refToId]
  );

  const lineTools = useMemo(
    () =>
      lines.map((line) => {
        const target = getLineToolTarget(line, templateById, snapshot.refToId);
        if (!target) return null;
        const key = draft.lineKeys[line.lineIndex];
        return resolveQuickTextLineTool({
          ...target,
          pickedTool: (key && draft.toolByKey[key]) || null,
        });
      }),
    [lines, templateById, snapshot.refToId, draft.lineKeys, draft.toolByKey]
  );

  const diff = useMemo(
    () =>
      buildAnnotationTemplatesQuickTextDiff({
        lines,
        lineColors,
        lineTools,
        templates: snapshot.templates,
        groups: snapshot.groups,
        refToId: snapshot.refToId,
      }),
    [lines, lineColors, lineTools, snapshot]
  );

  // handlers

  function setText(text) {
    setDraft((previous) => {
      const reconciled = reconcileQuickTextColors({
        text,
        lines: parseAnnotationTemplatesQuickText(text),
        previousLineKeys: previous.lineKeys,
        colorByKey: previous.colorByKey,
        palette,
      });
      return {
        text,
        ...reconciled,
        toolByKey: reconcileTools(reconciled.lineKeys, previous),
      };
    });
  }

  // Default tool of a line. The code of the line follows the tool — a strip
  // tool turns `(L)` into `(B)`, and back — so the text is rewritten.
  function setLineTool(lineIndex, toolKey) {
    setDraft((previous) => {
      const line = parseAnnotationTemplatesQuickText(previous.text)[lineIndex];
      const target = getLineToolTarget(line, templateById, snapshot.refToId);
      if (!target) return previous;

      const nextCode = target.template
        ? getQuickTextCodeForTemplate({
            ...target.template,
            defaultTool: toolKey,
          })
        : getQuickTextCodeForTool(target.code, toolKey);
      const text =
        line.code && line.code !== nextCode
          ? replaceLineCode(previous.text, lineIndex, nextCode)
          : previous.text;

      const reconciled = reconcileQuickTextColors({
        text,
        lines: parseAnnotationTemplatesQuickText(text),
        previousLineKeys: previous.lineKeys,
        colorByKey: previous.colorByKey,
        palette,
      });
      const key = reconciled.lineKeys[lineIndex];
      if (!key) return previous;

      return {
        text,
        ...reconciled,
        toolByKey: {
          ...reconcileTools(reconciled.lineKeys, previous),
          [key]: toolKey,
        },
      };
    });
  }

  function setLineColor(lineIndex, color) {
    setDraft((previous) => {
      const key = previous.lineKeys[lineIndex];
      if (!key) return previous;
      return {
        ...previous,
        colorByKey: { ...previous.colorByKey, [key]: color },
      };
    });
  }

  return {
    ready,
    text: draft.text,
    setText,
    lines,
    lineColors,
    setLineColor,
    lineToolKeys,
    lineTools,
    setLineTool,
    palette: palette ?? [],
    templates: snapshot.templates,
    refToId: snapshot.refToId,
    diff,
  };
}

// What the default tool of a line is resolved from: its template for a `[n]`
// line, its code for a new one. Null for a line that is not a valid template.
function getLineToolTarget(line, templateById, refToId) {
  if (line?.kind !== "TEMPLATE") return null;
  if (line.ref === null) return line.code ? { code: line.code } : null;
  const template = templateById.get(refToId?.[line.ref]);
  return template ? { template } : null;
}

// Tools picked on the lines, by line key, once the text changed. Like the
// colours, the tool of a new line follows it while it is typed (same number
// of lines: the key at the same index is the previous writing of the line).
function reconcileTools(lineKeys, previous) {
  const sameLineCount = previous.lineKeys?.length === lineKeys.length;
  const toolByKey = {};
  lineKeys.forEach((key, index) => {
    if (!key) return;
    const previousKey =
      sameLineCount && !key.startsWith("#") ? previous.lineKeys[index] : null;
    const tool =
      previous.toolByKey?.[key] ??
      (previousKey ? previous.toolByKey?.[previousKey] : null);
    if (tool) toolByKey[key] = tool;
  });
  return toolByKey;
}

// Text with the `(CODE)` of a line replaced.
const LINE_CODE_REGEX = /^(\s*(?:[-*•]\s*)?(?:\[\s*\d+\s*\]\s*)?\()[^)]*(\))/;

function replaceLineCode(text, lineIndex, code) {
  const rawLines = text.split("\n");
  rawLines[lineIndex] = rawLines[lineIndex].replace(
    LINE_CODE_REGEX,
    `$1${code}$2`
  );
  return rawLines.join("\n");
}
