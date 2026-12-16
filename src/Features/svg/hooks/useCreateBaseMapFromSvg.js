import useCreateBaseMapFromVectorDrawing from "Features/vectorImport/hooks/useCreateBaseMapFromVectorDrawing";

import buildSvgRecords from "../utils/buildSvgRecords.js";
import rasterizeSvgFile from "../utils/rasterizeSvg.js";
import { renderVectorDrawingFile } from "Features/vectorImport/utils/drawVectorDrawing.js";

const SVG_SOURCE = {
  label: "SVG",
  flag: "fromSVG",
  provenanceKey: "svg",
  listingBaseMapIdKey: "svgBaseMapId",
  sourceFileKey: "svgSource",
  logSource: "svg",
  buildRecords: buildSvgRecords,
};

export default function useCreateBaseMapFromSvg() {
  const createBaseMap = useCreateBaseMapFromVectorDrawing();

  return ({ file, ...args }) =>
    createBaseMap({
      ...args,
      file,
      source: {
        ...SVG_SOURCE,
        // Native rasterization first; the drawing of the imported geometry
        // is the fallback for files the browser refuses as an image.
        renderReferenceFile: async ({
          drawing,
          frame,
          hiddenLayers,
          fileName,
        }) => {
          try {
            return await rasterizeSvgFile({
              file,
              frame,
              hiddenLayers,
              fileName,
            });
          } catch {
            return renderVectorDrawingFile(
              drawing,
              frame,
              hiddenLayers,
              fileName
            );
          }
        },
      },
    });
}
