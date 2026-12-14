import { useEffect, useMemo, useState } from "react";

import useColorPalettes from "Features/colors/hooks/useColorPalettes";

import db from "App/db/db";

import reconcileQuickTextColors from "Features/annotations/utils/reconcileQuickTextColors";
import {
  buildBusinessObjectsQuickTextDiff,
  parseBusinessObjectsQuickText,
  serializeBusinessObjectsToQuickText,
} from "../utils/businessObjectsQuickText";

const EMPTY_SNAPSHOT = { businessObjects: [], refToId: {} };
const LINE_KIND = "OBJECT";

// State of the « Création rapide » tab of the business object creation
// dialog: the text, the colour of each line and the diff with the listing
// (grammar and rules: utils/businessObjectsQuickText).
//
// The text is generated once per listing, when the tab is first shown
// (`enabled`): the `[n]` references point to the objects of that snapshot,
// so they stay valid whatever happens to the listing meanwhile.
// listing: null = a listing created with the objects (empty text).
// hasColor: the type carries a colour (feature color) — otherwise no colour
// is read nor written.
export default function useBusinessObjectsQuickText({
  listing,
  enabled,
  hasColor,
}) {
  // data

  const palettes = useColorPalettes();
  const palette = hasColor
    ? (
        palettes.find((p) => p.key === "brand") ??
        palettes.find((p) => p.key === "spectre")
      )?.colors
    : null;

  // state

  // loadedKey: listing the text was generated for (undefined = not yet)
  const [loadedKey, setLoadedKey] = useState();
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [draft, setDraft] = useState({
    text: "",
    lineKeys: [],
    colorByKey: {},
  });

  const listingId = listing?.id ?? null;
  const listingKey = listingId ?? "";
  const ready = loadedKey === listingKey;

  // effects

  useEffect(() => {
    if (!enabled || ready) return;
    let cancelled = false;

    (async () => {
      const businessObjects = listingId
        ? (
            await db.businessObjects
              .where("listingId")
              .equals(listingId)
              .toArray()
          ).filter((o) => !o.deletedAt)
        : [];
      if (cancelled) return;

      const { text, refToId, colorByRef } =
        serializeBusinessObjectsToQuickText(businessObjects);
      const colorByKey = {};
      Object.entries(colorByRef).forEach(
        ([ref, color]) => (colorByKey[`#${ref}`] = color)
      );

      setSnapshot({ businessObjects, refToId });
      setDraft({
        text,
        ...reconcileQuickTextColors({
          text,
          lines: parseBusinessObjectsQuickText(text),
          colorByKey,
          palette,
          lineKind: LINE_KIND,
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
    () => parseBusinessObjectsQuickText(draft.text),
    [draft.text]
  );

  const lineColors = useMemo(
    () => draft.lineKeys.map((key) => (key && draft.colorByKey[key]) || null),
    [draft.lineKeys, draft.colorByKey]
  );

  const diff = useMemo(
    () =>
      buildBusinessObjectsQuickTextDiff({
        listing,
        businessObjects: snapshot.businessObjects,
        lines,
        lineColors,
        refToId: snapshot.refToId,
        hasColor,
      }),
    [listing, lines, lineColors, snapshot, hasColor]
  );

  // handlers

  function setText(text) {
    setDraft((previous) => ({
      text,
      ...reconcileQuickTextColors({
        text,
        lines: parseBusinessObjectsQuickText(text),
        previousLineKeys: previous.lineKeys,
        colorByKey: previous.colorByKey,
        palette,
        lineKind: LINE_KIND,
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
    hasExistingObjects: snapshot.businessObjects.length > 0,
    diff,
  };
}
