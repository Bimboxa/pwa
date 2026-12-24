import { useMemo, useRef } from "react";
import { useSelector } from "react-redux";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";

import getItemsByKey from "Features/misc/utils/getItemsByKey";
import getLegendGroupHeaders, {
  normalizeLegendGroupLabel,
} from "Features/legend/utils/getLegendGroupHeaders";
import isComponentTemplate from "Features/annotationComponents/utils/isComponentTemplate";
import { getOffsetLineLegendProps } from "Features/annotations/utils/getAnnotationOffsetLineConfig";
import { getCirculationLegendProps } from "Features/annotations/utils/getCirculationArrowPath";
import getAnnotationBandConfig from "Features/annotations/utils/getAnnotationBandConfig";
import getAnnotationTerminationConfig from "Features/annotations/utils/getAnnotationTerminationConfig";
import getAnnotationSvgIcon from "Features/annotations/utils/getAnnotationSvgIcon";
import getRectangleLockedSizeLabel from "Features/rectangles/utils/getRectangleLockedSizeLabel";

export default function useLegendItems() {
  // data

  const baseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  const annotationsUpdatedAt = useSelector((s) => s.annotations.annotationsUpdatedAt);

  const annotationTemplates = useAnnotationTemplates();

  const annotations = useAnnotationsV2({
    caller: "useLegendItems",
    filterByBaseMapId: baseMapId,
    excludeListingsIds: hiddenListingsIds,
    withListingName: true,
  });

  // helpers - annotationTemplateById

  const annotationTemplateById = useMemo(
    () => getItemsByKey(annotationTemplates, "id"),
    [annotationTemplates]
  );

  // memoize legend items construction — use annotationsUpdatedAt as stable dep

  const prevRef = useRef(null);
  const legendItems = useMemo(() => {
    if (!annotations || annotations.length === 0) return prevRef.current || [];

    const items = [];
    const idsMap = {};
    const legendItemsByListingName = [];

    annotations.filter(a => a.type !== "IMAGE").forEach((annotation) => {
      const templateId = annotation.annotationTemplateId;
      if (templateId) {
        const template = annotationTemplateById[templateId];
        // A « Composant » stands in the legend through the templates it
        // generates, never through its own row.
        if (isComponentTemplate(template)) return;
        if (!idsMap[templateId] && !template?.hidden && !template?.hiddenInLegend) {
          idsMap[templateId] = annotation;
          const { iconKey, fillColor, strokeColor, type, closeLine, listingName, variant, strokeType, fillType } =
            annotation;
          const newLegendItem = {
            id: templateId,
            listingName,
            type,
            iconKey,
            strokeColor,
            strokeType: strokeType ?? template?.strokeType,
            // POLYLINE glyph: thickness (when in screen px) of the line.
            strokeWidth: annotation.strokeWidth ?? template?.strokeWidth,
            strokeWidthUnit: annotation.strokeWidthUnit ?? template?.strokeWidthUnit,
            fillColor,
            fillType,
            // "Ligne de déport" drawn: the glyph is that line.
            offsetLine: getOffsetLineLegendProps(annotation, template),
            // CIRCULATION: the glyph is the band with an arrow inside.
            circulation: getCirculationLegendProps(annotation, template),
            // Support symbols: the glyph is the band pattern / the termination.
            bandStyle:
              type === "STRIP" ? getAnnotationBandConfig(annotation).style : null,
            terminationStyle:
              type === "POINT" && getAnnotationTerminationConfig(annotation).enabled
                ? getAnnotationTerminationConfig(annotation).style
                : null,
            // POINT « Contenu SVG »: the pictogram drawn over the glyph.
            svgIconDataUrl:
              type === "POINT"
                ? (getAnnotationSvgIcon(template)?.dataUrl ?? null)
                : null,
            label: (() => {
              const name = template?.labelLegend || (template?.label ?? "A définir");
              // locked RECTANGLE dimensions, then the height
              const sizeLabel = getRectangleLockedSizeLabel(template);
              const base = sizeLabel ? `${name} ${sizeLabel}` : name;
              const h = Number(template?.height);
              return Number.isFinite(h) && h > 0
                ? `${base} [ht. ${h.toFixed(2)} m]`
                : base;
            })(),
            groupLabel: template?.groupLabel,
            groupLabelLegend: template?.groupLabelLegend,
            groupLabelHiddenInLegend: Boolean(template?.groupLabelHiddenInLegend),
            closeLine,
            variant,
          };

          if (!legendItemsByListingName[listingName]) {
            legendItemsByListingName[listingName] = [newLegendItem];
          } else {
            legendItemsByListingName[listingName].push(newLegendItem);
          }
        }
      }
    });

    // legendItemsByListingName => legendItems
    Object.entries(legendItemsByListingName).forEach(([listingName, itemsGroup]) => {
      items.push({ type: "listingName", name: listingName });
      const normalize = normalizeLegendGroupLabel;
      const groupHeaders = getLegendGroupHeaders(itemsGroup);
      const sortedItems = itemsGroup.sort((a, b) => {
        const gA = normalize(a.groupLabel);
        const gB = normalize(b.groupLabel);
        if (gA !== gB) {
          if (!gA) return 1;
          if (!gB) return -1;
          return gA.localeCompare(gB);
        }
        return a.label.localeCompare(b.label);
      });
      let currentGroup = null;
      for (const item of sortedItems) {
        const ng = normalize(item.groupLabel);
        if (ng && ng !== currentGroup) {
          // header hidden in the legend: a divider keeps the group apart
          const header = groupHeaders[ng];
          if (!header.hidden) items.push({ type: "groupLabel", name: header.name });
          else if (currentGroup !== null) items.push({ type: "groupDivider" });
        } else if (!ng && currentGroup) {
          items.push({ type: "groupDivider" });
        }
        currentGroup = ng;
        items.push(item);
      }
    });

    prevRef.current = items;
    return items;
  }, [annotationsUpdatedAt, annotationTemplateById]);

  return legendItems;
}
