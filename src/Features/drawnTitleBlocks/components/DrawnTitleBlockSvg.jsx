import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import { sortOpeningsLast } from "Features/annotations/utils/isOpeningAnnotation";

import NodeAnnotationStatic from "Features/mapEditorGeneric/components/NodeAnnotationStatic";

import useReferentials from "../hooks/useReferentials";
import resolveDrawnTitleBlockText from "../utils/resolveDrawnTitleBlockText";

// A drawn title block laid over a whole sheet: its annotations (resolved,
// pixel space of the sheet image) rendered by the map editor nodes in an svg
// fitted to the page (`pageDims`, in the units of the parent svg — pt). Text
// annotations of a template print their resolved content (free field,
// computed value or referential) instead of the drawn text.
//
// Tagged data-drawn-title-block: the Carnet PDF export hides it from the
// page raster and redraws it as vector content (collectDrawnTitleBlockVector).
export default function DrawnTitleBlockSvg({
  titleBlock,
  pageDims,
  values,
  bindings,
  referentialValues: referentialValuesProp,
  spriteImage: spriteImageProp,
}) {
  // data

  // The PDF export renders the title block off screen and reads it back
  // right away: it passes the values these (asynchronous) hooks resolve.
  const hookSpriteImage = useAnnotationSpriteImage();
  const { valuesByKey: hookReferentialValues } = useReferentials();
  const spriteImage = spriteImageProp ?? hookSpriteImage;
  const referentialValues = referentialValuesProp ?? hookReferentialValues;

  // helpers

  const render = titleBlock?.render;
  const imageSize = render?.imageSize;
  if (!imageSize?.width || !imageSize?.height || !pageDims?.width) return null;

  const annotations = render.annotations ?? [];
  const viewBoxStr = `0 0 ${imageSize.width} ${imageSize.height}`;
  const containerK = pageDims.width / imageSize.width;

  const nonLabelAnnotations = sortOpeningsLast(
    annotations.filter((a) => a.type !== "LABEL")
  );
  const labelAnnotations = annotations.filter((a) => a.type === "LABEL");

  const getOverride = (annotation) => {
    if (annotation.type !== "FREE_TEXT") return undefined;
    const text = resolveDrawnTitleBlockText(annotation, {
      values,
      bindings,
      referentialValues,
    });
    // no placeholder on a document: an empty text prints nothing
    return text === undefined
      ? { placeholder: "" }
      : { textContent: text, placeholder: "" };
  };

  const renderNode = (annotation) => (
    <NodeAnnotationStatic
      key={annotation.id}
      annotation={annotation}
      annotationOverride={getOverride(annotation)}
      imageSize={imageSize}
      baseMapMeterByPx={render.meterByPx ?? null}
      containerK={containerK}
      spriteImage={spriteImage}
      printMode
    />
  );

  // render

  return (
    <g data-drawn-title-block style={{ pointerEvents: "none" }}>
      <svg
        x={0}
        y={0}
        width={pageDims.width}
        height={pageDims.height}
        viewBox={viewBoxStr}
      >
        {nonLabelAnnotations.map(renderNode)}
      </svg>
      {labelAnnotations.length > 0 && (
        <svg
          x={0}
          y={0}
          width={pageDims.width}
          height={pageDims.height}
          viewBox={viewBoxStr}
          overflow="visible"
        >
          {labelAnnotations.map(renderNode)}
        </svg>
      )}
    </g>
  );
}
