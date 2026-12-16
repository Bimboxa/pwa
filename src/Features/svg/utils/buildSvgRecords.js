import buildVectorImportRecords from "../../vectorImport/utils/buildVectorImportRecords.js";

// SVG provenance on top of the shared vector import records.
export default function buildSvgRecords({ baseMapId, ...args }) {
  return buildVectorImportRecords({
    ...args,
    baseMapId,
    tagLayer: (layer, { initiallyHidden }) => ({
      svgBaseMapId: baseMapId,
      svgLayerName: layer.name,
      svgInitiallyHidden: initiallyHidden,
    }),
    tagAnnotation: (object) => ({
      ...(object.elementId && { svgElementId: object.elementId }),
      svgElementType: object.sourceType,
      fromSVG: true,
    }),
  });
}
