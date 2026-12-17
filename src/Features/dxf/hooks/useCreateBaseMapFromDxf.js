import useCreateBaseMapFromVectorDrawing from "Features/vectorImport/hooks/useCreateBaseMapFromVectorDrawing";

const DXF_SOURCE = {
  label: "DXF",
  flag: "fromDXF",
  provenanceKey: "dxf",
  sourceFileKey: "dxfSource",
  logSource: "dxf",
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
