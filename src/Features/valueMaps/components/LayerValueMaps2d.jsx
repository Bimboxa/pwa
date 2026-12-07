import { useEffect, useMemo, useRef, useState } from "react";

import { useSelector } from "react-redux";

import useValueMapListings from "../hooks/useValueMapListings";

import getValueMapDisplay, {
  formatValueMapValue,
  getShownRange,
  getShownValues,
} from "../utils/getValueMapDisplay";
import {
  getValueMapValueAt,
  rasterizeValueMap,
  valueMapToDataUrl,
} from "../utils/rasterizeValueMap";

// One coloured map: the field's values rasterized once per (map, field,
// variant, scale), shown as a picture stretched over the mesh's rectangle.
function ImageValueMap({ map, values, range, palette, opacity, pxByMeter }) {
  const picture = useMemo(() => {
    const raster = rasterizeValueMap({
      nodes: map.nodes,
      triangles: map.triangles,
      values,
      domain: range.domain,
      palette,
    });
    return raster
      ? { url: valueMapToDataUrl(raster), bounds: raster.bounds }
      : null;
  }, [map, values, range.domain[0], range.domain[1], palette]);

  if (!picture?.url) return null;
  const { bounds } = picture;

  return (
    <image
      href={picture.url}
      x={bounds.x * pxByMeter}
      y={bounds.y * pxByMeter}
      width={bounds.width * pxByMeter}
      height={bounds.height * pxByMeter}
      preserveAspectRatio="none"
      opacity={opacity}
      style={{ pointerEvents: "none" }}
    />
  );
}

// World-space layer of the 2D editor: the value maps ("cartes de valeurs")
// of the scope's value-map listings on this base map — the field each
// listing currently shows (popper: SectionPopperValueMaps), drawn over the
// plan and its annotations at the listing's opacity. Hovering a map reads
// the value under the cursor. Display only: it never takes a pointer event
// (the hover is read from the window). Renders nothing without a map.
export default function LayerValueMaps2d({ baseMap, basePose }) {
  // data

  const items = useValueMapListings();
  const displayByListingId = useSelector(
    (s) => s.valueMaps.displayByListingId
  );
  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);

  // state

  const worldRef = useRef(null);
  const [hover, setHover] = useState(null); // { x, y, text } base map px

  // helpers

  const meterByPx = baseMap?.meterByPx;
  const pxByMeter = meterByPx > 0 ? 1 / meterByPx : null;

  const shown = useMemo(() => {
    if (!baseMap?.id || !pxByMeter) return [];
    const out = [];
    for (const { listing, maps } of items) {
      const display = getValueMapDisplay(
        listing,
        displayByListingId[listing.id],
        hiddenListingsIds
      );
      if (display.hidden || !display.field) continue;
      const map = maps.find((m) => m.baseMapId === baseMap.id);
      const values = getShownValues(map, display);
      const range = getShownRange(maps, display);
      if (!map || !values || !range) continue;
      out.push({ listing, map, values, range, display });
    }
    return out;
  }, [items, displayByListingId, hiddenListingsIds, baseMap?.id, pxByMeter]);

  const shownRef = useRef(shown);
  shownRef.current = shown;
  const hasShown = shown.length > 0;

  // effects — value under the cursor, read from the window so the layer
  // stays out of the editor's own gestures

  useEffect(() => {
    if (!hasShown || !meterByPx) return undefined;
    let frame = null;
    let last = null;

    const read = () => {
      frame = null;
      const ctm = worldRef.current?.getScreenCTM?.();
      if (!ctm || !last) return;
      const point = new DOMPoint(last.x, last.y).matrixTransform(ctm.inverse());
      // topmost listing first
      for (let i = shownRef.current.length - 1; i >= 0; i--) {
        const { map, values, display } = shownRef.current[i];
        const value = getValueMapValueAt(
          { nodes: map.nodes, triangles: map.triangles, values },
          point.x * meterByPx,
          point.y * meterByPx
        );
        if (value === null) continue;
        const text = `${display.field.label} = ${formatValueMapValue(value, display.field)}`;
        setHover({ x: point.x, y: point.y, text });
        return;
      }
      setHover((current) => (current ? null : current));
    };

    const handleMove = (e) => {
      last = { x: e.clientX, y: e.clientY };
      if (frame === null) frame = requestAnimationFrame(read);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handleMove);
      if (frame !== null) cancelAnimationFrame(frame);
      setHover(null);
    };
  }, [hasShown, meterByPx]);

  // render

  if (!hasShown || !(basePose?.k > 0)) return null;

  const zoomScale = `calc(1 / (var(--map-zoom, 1) * ${basePose.k}))`;

  return (
    <g
      ref={worldRef}
      transform={`translate(${basePose.x}, ${basePose.y}) scale(${basePose.k})`}
      style={{ pointerEvents: "none" }}
    >
      {shown.map(({ listing, map, values, range, display }) => (
        <ImageValueMap
          key={listing.id}
          map={map}
          values={values}
          range={range}
          palette={display.field.palette}
          opacity={display.opacity}
          pxByMeter={pxByMeter}
        />
      ))}

      {hover && (
        <g transform={`translate(${hover.x}, ${hover.y})`}>
          <g style={{ transform: `scale(${zoomScale})` }}>
            <text
              x={14}
              y={-10}
              fill="#111"
              stroke="#fff"
              strokeWidth={4}
              paintOrder="stroke"
              fontSize={13}
              fontWeight={600}
              style={{ userSelect: "none" }}
            >
              {hover.text}
            </text>
          </g>
        </g>
      )}
    </g>
  );
}
