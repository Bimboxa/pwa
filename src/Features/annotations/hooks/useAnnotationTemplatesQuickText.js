import { useEffect, useMemo, useState } from "react";

import useColorPalettes from "Features/colors/hooks/useColorPalettes";

import db from "App/db/db";

import buildAnnotationTemplatesQuickTextDiff from "../utils/buildAnnotationTemplatesQuickTextDiff";
import parseAnnotationTemplatesQuickText from "../utils/parseAnnotationTemplatesQuickText";
import reconcileQuickTextColors from "../utils/reconcileQuickTextColors";
import serializeAnnotationTemplatesToQuickText from "../utils/serializeAnnotationTemplatesToQuickText";
import sortAnnotationTemplatesByOrder from "../utils/sortAnnotationTemplatesByOrder";

const EMPTY_SNAPSHOT = { templates: [], groups: [], refToId: {} };

// State of the « Saisie rapide » tab of the « Nouveau gabarit » dialog: the
// text, the colour of each line and the diff with the listing.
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

  const diff = useMemo(
    () =>
      buildAnnotationTemplatesQuickTextDiff({
        lines,
        lineColors,
        templates: snapshot.templates,
        groups: snapshot.groups,
        refToId: snapshot.refToId,
      }),
    [lines, lineColors, snapshot]
  );

  // handlers

  function setText(text) {
    setDraft((previous) => ({
      text,
      ...reconcileQuickTextColors({
        text,
        lines: parseAnnotationTemplatesQuickText(text),
        previousLineKeys: previous.lineKeys,
        colorByKey: previous.colorByKey,
        palette,
      }),
    }));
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
    palette: palette ?? [],
    templates: snapshot.templates,
    refToId: snapshot.refToId,
    diff,
  };
}
