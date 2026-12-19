// Layered GLB: name of the layer of the elements that belong to none, and
// color of a layer whose elements carry no material color.
const DEFAULT_LAYER_NAME = "Sans calque";
const DEFAULT_LAYER_COLOR = "#9e9e9e";

// The layers of a model (getGlbLayers) as the import dialogs list them and
// as createGlbLayersAnnotationsService takes them: one item per layer — the
// future annotation template — without the elements left out (too dense).
//
// → [{ label, color, opacity, templateProps, elements: [{ label,
//      positions }], elementCount, skippedCount }]
export default function getGlbLayerItems(glbLayers) {
  return (glbLayers?.layers ?? []).map((layer) => {
    const elements = layer.elements
      .filter((element) => !element.isTooDense)
      .map((element) => ({
        label: element.name,
        positions: element.positions,
      }));
    return {
      label: layer.name || DEFAULT_LAYER_NAME,
      color: layer.color ?? DEFAULT_LAYER_COLOR,
      opacity: layer.opacity ?? 1,
      templateProps: layer.templateProps ?? null,
      elements,
      elementCount: elements.length,
      skippedCount: layer.elements.length - elements.length,
    };
  });
}

// "12 annotations créées dans 3 gabarits (1 élément ignoré)." — toaster of
// both import flows. result: createGlbLayersAnnotationsService.
export function getGlbLayersResultMessage(result) {
  const annotationCount = result.annotations.length;
  const templateCount = result.templateCount + result.reusedTemplateCount;
  const skippedS = result.skippedCount
    ? ` (${result.skippedCount} ${result.skippedCount > 1 ? "éléments ignorés" : "élément ignoré"})`
    : "";
  return `${annotationCount} ${annotationCount > 1 ? "annotations créées" : "annotation créée"} dans ${templateCount} ${templateCount > 1 ? "gabarits" : "gabarit"}${skippedS}.`;
}
