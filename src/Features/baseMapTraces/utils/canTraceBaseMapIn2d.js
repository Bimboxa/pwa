import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";

// A base map can be shown as a "trace" (red line) in the 2D editor when it
// stands VERTICAL while the displayed base map (`host`) lies HORIZONTAL: seen
// from above, its plane is a line. Both need a scale to be placed.

function getMeterByPx(baseMap) {
  return typeof baseMap?.getMeterByPx === "function"
    ? baseMap.getMeterByPx()
    : baseMap?.meterByPx;
}

export default function canTraceBaseMapIn2d(source, host) {
  if (!source || !host || source.id === host.id) return false;
  if (!getMeterByPx(source) || !getMeterByPx(host)) return false;
  return (
    getBaseMapTransform(source).orientation === "VERTICAL" &&
    getBaseMapTransform(host).orientation !== "VERTICAL"
  );
}
