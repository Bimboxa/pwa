import useCreateBaseMapFromVectorDrawing from "Features/vectorImport/hooks/useCreateBaseMapFromVectorDrawing";

import buildDxfRecords from "../utils/buildDxfRecords.js";

const DXF_SOURCE = {
  label: "DXF",
  flag: "fromDXF",
  provenanceKey: "dxf",
  listingBaseMapIdKey: "dxfBaseMapId",
  sourceFileKey: "dxfSource",
  logSource: "dxf",
  buildRecords: buildDxfRecords,
};

export default function useCreateBaseMapFromDxf() {
  const createBaseMap = useCreateBaseMapFromVectorDrawing();

  return ({ unit, ...args }) =>
    createBaseMap({
      ...args,
      metersPerUnit: unit?.meters,
      source: { ...DXF_SOURCE, provenance: { unitCode: unit?.code } },
    });
}
