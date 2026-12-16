// Width of a single text line at the given height, in the same unit.
// Workers can measure with OffscreenCanvas; the fallback is for older
// browsers and for tests.
let measureContext;
export default function measureTextWidth(text, height) {
  if (measureContext === undefined) {
    measureContext =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(1, 1).getContext("2d")
        : null;
  }
  if (!measureContext) return text.length * height * 0.6;
  measureContext.font = "100px Arial";
  return (measureContext.measureText(text).width * height) / 100;
}
