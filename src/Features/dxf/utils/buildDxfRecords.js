import buildVectorImportRecords from "../../vectorImport/utils/buildVectorImportRecords.js";

// DXF provenance on top of the shared vector import records.
export default function buildDxfRecords({ baseMapId, ...args }) {
  return buildVectorImportRecords({
    ...args,
    baseMapId,
    tagLayer: (layer, { initiallyHidden }) => ({
      dxfBaseMapId: baseMapId,
      dxfLayerName: layer.name,
      dxfInitiallyHidden: initiallyHidden,
    }),
    tagAnnotation: (object) => ({
      dxfHandle: object.handle,
      dxfEntityType: object.sourceType,
      ...(object.dimensionHandle && {
        dxfDimensionHandle: object.dimensionHandle,
      }),
      ...(object.kind === "POLYGON" && { dxfPatternName: object.patternName }),
      fromDXF: true,
    }),
  });
}
