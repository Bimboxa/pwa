import {
  LineCapStyle,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from "pdf-lib";

import sanitizeWinAnsiText from "Features/titleBlocks/utils/sanitizeWinAnsiText";

// Vector redraw of the items read by collectSvgVectorItems with pdf-lib.
// Item matrices map element units to page points in SVG coords (top-left
// origin, y down); pdf-lib is bottom-left, y up.
//
// Matrices are [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f.

// m2 applied first, then m1
function multiply(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

const FLIP_Y = [1, 0, 0, -1, 0, 0];

const LINE_CAPS = {
  butt: LineCapStyle.Butt,
  round: LineCapStyle.Round,
  square: LineCapStyle.Projecting,
};

const toRgb = (c) => rgb(c.r, c.g, c.b);

function getImageKind(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg";
  return null;
}

// Any other picture (svg, webp…) goes through a canvas.
function rasterizeToPng(href) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1;
      canvas.height = img.naturalHeight || 1;
      canvas.getContext("2d").drawImage(img, 0, 0);
      canvas.toBlob(
        (blob) =>
          blob
            ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)))
            : reject(new Error("canvas export failed")),
        "image/png"
      );
    };
    img.onerror = () => reject(new Error("image load failed"));
    img.src = href;
  });
}

// Embeds the pictures of the items once per document (async), then serves
// them synchronously to drawSvgVectorItemsOnPdfPage.
export function createSvgImageProvider(pdfDoc) {
  const images = new Map(); // href → PDFImage | null
  return {
    async ensure(items) {
      for (const item of items ?? []) {
        if (item.kind !== "image" || images.has(item.href)) continue;
        let image = null;
        try {
          let bytes = new Uint8Array(
            await (await fetch(item.href)).arrayBuffer()
          );
          let kind = getImageKind(bytes);
          if (!kind) {
            bytes = await rasterizeToPng(item.href);
            kind = "png";
          }
          image =
            kind === "png"
              ? await pdfDoc.embedPng(bytes)
              : await pdfDoc.embedJpg(bytes);
        } catch (err) {
          console.error("[drawn title block pdf] image embed failed", err);
        }
        images.set(item.href, image);
      }
    },
    get(href) {
      return images.get(href) ?? null;
    },
  };
}

/**
 * @param {PDFPage} pdfPage
 * @param {Object[]} items - collectSvgVectorItems output
 * @param {Object} options
 * @param {Object} options.imageProvider - createSvgImageProvider
 * @param {{regular, bold}} options.fonts - embedded fonts of the <text> items
 */
export default function drawSvgVectorItemsOnPdfPage(
  pdfPage,
  items,
  { imageProvider, fonts } = {}
) {
  if (!items?.length) return;
  const pageHeight = pdfPage.getSize().height;
  // SVG page coords → pdf coords
  const toPdf = [1, 0, 0, -1, 0, pageHeight];

  for (const item of items) {
    const base = multiply(toPdf, item.matrix);

    if (item.kind === "path") {
      // drawSvgPath flips the y axis itself (scale(1, -1)): cancelled here
      const m = multiply(base, FLIP_Y);
      pdfPage.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(...m)
      );
      try {
        pdfPage.drawSvgPath(item.d, {
          x: 0,
          y: 0,
          ...(item.fill && {
            color: toRgb(item.fill.color),
            opacity: item.fill.opacity,
          }),
          ...(item.stroke && {
            borderColor: toRgb(item.stroke.color),
            borderOpacity: item.stroke.opacity,
            borderWidth: item.strokeWidth,
            borderLineCap: LINE_CAPS[item.lineCap] ?? LineCapStyle.Butt,
            ...(item.dash && { borderDashArray: item.dash }),
          }),
          ...(!item.stroke && { borderWidth: 0 }),
        });
      } catch (err) {
        console.error("[drawn title block pdf] path skipped", err);
      }
      pdfPage.pushOperators(popGraphicsState());
      continue;
    }

    if (item.kind === "image") {
      const image = imageProvider?.get(item.href);
      if (!image) continue;
      // picture space is y up: origin at the bottom-left corner of the rect
      const m = multiply(
        base,
        multiply([1, 0, 0, 1, item.x, item.y + item.height], FLIP_Y)
      );
      pdfPage.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(...m)
      );
      pdfPage.drawImage(image, {
        x: 0,
        y: 0,
        width: item.width,
        height: item.height,
        opacity: item.opacity,
      });
      pdfPage.pushOperators(popGraphicsState());
      continue;
    }

    if (item.kind === "text") {
      const font = item.bold ? fonts?.bold : fonts?.regular;
      const text = sanitizeWinAnsiText(item.text);
      if (!font || !text) continue;
      // text space is y up: origin on the baseline
      const m = multiply(base, multiply([1, 0, 0, 1, item.x, item.y], FLIP_Y));
      pdfPage.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(...m)
      );
      pdfPage.drawText(text, {
        x: 0,
        y: 0,
        size: item.fontSize,
        font,
        color: toRgb(item.color),
        opacity: item.opacity,
      });
      pdfPage.pushOperators(popGraphicsState());
    }
  }
}
