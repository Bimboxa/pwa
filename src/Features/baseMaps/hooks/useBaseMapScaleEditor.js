import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { triggerEntitiesTableUpdate } from "Features/entities/entitiesSlice";

import db from "App/db/db";

import getBaseMapBlueprintScale, {
  getMeterByPxFromBlueprintScale,
} from "../utils/getBaseMapBlueprintScale";
import {
  applyPrintZoneFormatChange,
  formatPrintZoneScale,
  getMeterByPxFromPrintZone,
  getScaleFromPrintZone,
  roundPrintZone,
} from "../utils/printZone";
import {
  getWhitePageMeterByPx,
  getWhitePageScale,
} from "../utils/whitePageScale";

// « 1 : N » scale of a base map, editable (edit toolbar of the base map).
// Editing it RECALIBRATES the base map (meterByPx, hence every quantity
// measured on it). The scale is the one the image itself was drawn at:
// - base map cut from a PDF page: its blueprint scale (same value as
//   FieldBaseMapBlueprintScale);
// - white page: the scale of its sheet (whitePageScale);
// - any other image has no scale of its own: the one it prints at on its
//   sheet (print zone).
// Print zone: a sheet fixed at 1:N keeps ITS scale, so it is resized (about
// its centre) to the new resolution — the base map grows / shrinks in the
// sheet. A free sheet is left as it is. Exception, the plain image, whose
// scale IS the one of its sheet: a fixed sheet takes the new value.
// Returns { available, valueS, commitText }.
export default function useBaseMapScaleEditor(baseMap) {
  const dispatch = useDispatch();

  // helpers

  const baseMapId = baseMap?.id;
  const meterByPx = baseMap?.getMeterByPx?.();
  const zone = baseMap?.getPrintZone?.() ?? null;
  const { scale: blueprintScale, dpi } = getBaseMapBlueprintScale(baseMap);
  const isWhitePage = !dpi && Boolean(baseMap?.isWhitePage?.());
  const hasOwnScale = Boolean(dpi) || isWhitePage;
  const scale = dpi
    ? blueprintScale
    : isWhitePage
      ? getWhitePageScale(meterByPx)
      : getScaleFromPrintZone(zone, meterByPx);
  const available = Boolean(
    baseMapId && !baseMap.isPhoto && (hasOwnScale || zone)
  );

  // handlers

  async function commitText(text) {
    if (!available) return;
    const next = Number(
      String(text ?? "")
        .replace(",", ".")
        .trim()
    );
    if (!Number.isFinite(next) || next <= 0) return;
    // Unchanged displayed value: nothing to write.
    if (scale > 0 && formatPrintZoneScale(next) === formatPrintZoneScale(scale))
      return;

    const updates = {};
    if (dpi) {
      updates.meterByPx = getMeterByPxFromBlueprintScale(next, dpi);
      updates.createdFrom = {
        ...baseMap.createdFrom,
        blueprintScale: String(next),
      };
    } else if (isWhitePage) {
      updates.meterByPx = getWhitePageMeterByPx(next);
    } else {
      updates.meterByPx = getMeterByPxFromPrintZone({ ...zone, scale: next });
    }
    if (!(updates.meterByPx > 0)) return;

    if (zone?.scale > 0) {
      updates.printZone = roundPrintZone(
        hasOwnScale
          ? // the sheet stays at 1:zone.scale: the image resizes in it
            applyPrintZoneFormatChange(zone, { meterByPx: updates.meterByPx })
          : { ...zone, scale: next }
      );
    }

    await db.baseMaps.update(baseMapId, updates);
    dispatch(triggerEntitiesTableUpdate("baseMaps"));
    dispatch(triggerAnnotationsUpdate());
  }

  return {
    available,
    valueS: scale > 0 ? formatPrintZoneScale(scale) : "",
    commitText,
  };
}
