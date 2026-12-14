// Node test of the geolocation helpers.
// Run: node src/Features/geolocation/utils/geolocation.test.mjs

import {
  getCcCaptureGeometry,
  getCcZoneEpsg,
  getCcGridConvergenceDeg,
} from "../../satelliteMap/utils/ccProjection.js";
import { eastNorthToLatLng, latLngToEastNorth } from "./localTangentPlane.js";
import { latLngToWorld, worldToLatLng } from "./worldGeolocation.js";
import {
  getFrameGeolocation,
  getWorldGeolocationFromFrame,
} from "./frameGeolocation.js";
import getBaseMapGeolocation from "./getBaseMapGeolocation.js";
import getWorldGeolocationFromBaseMap from "./getWorldGeolocationFromBaseMap.js";
import getBaseMapPlacementFromGeolocation from "./getBaseMapPlacementFromGeolocation.js";
import getLatLngPositionOnBaseMap from "./getLatLngPositionOnBaseMap.js";
import readExifGpsFromBuffer from "./readExifGpsFromBuffer.js";

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
  if (!ok) failures += 1;
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;

// Vincenty inverse (WGS84) — independent distance reference.
function vincenty(p1, p2) {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const b = a * (1 - f);
  const rad = (d) => (d * Math.PI) / 180;
  const L = rad(p2.lng - p1.lng);
  const U1 = Math.atan((1 - f) * Math.tan(rad(p1.lat)));
  const U2 = Math.atan((1 - f) * Math.tan(rad(p2.lat)));
  const [sU1, cU1, sU2, cU2] = [
    Math.sin(U1),
    Math.cos(U1),
    Math.sin(U2),
    Math.cos(U2),
  ];
  let lambda = L;
  let sinS, cosS, sigma, cos2A, cos2Sm;
  for (let i = 0; i < 100; i += 1) {
    const sL = Math.sin(lambda);
    const cL = Math.cos(lambda);
    sinS = Math.hypot(cU2 * sL, cU1 * sU2 - sU1 * cU2 * cL);
    cosS = sU1 * sU2 + cU1 * cU2 * cL;
    sigma = Math.atan2(sinS, cosS);
    const sinA = (cU1 * cU2 * sL) / sinS;
    cos2A = 1 - sinA * sinA;
    cos2Sm = cosS - (2 * sU1 * sU2) / cos2A;
    const C = (f / 16) * cos2A * (4 + f * (4 - 3 * cos2A));
    const next =
      L +
      (1 - C) *
        f *
        sinA *
        (sigma + C * sinS * (cos2Sm + C * cosS * (-1 + 2 * cos2Sm * cos2Sm)));
    if (Math.abs(next - lambda) < 1e-13) {
      lambda = next;
      break;
    }
    lambda = next;
  }
  const u2 = (cos2A * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS =
    B *
    sinS *
    (cos2Sm +
      (B / 4) *
        (cosS * (-1 + 2 * cos2Sm * cos2Sm) -
          (B / 6) *
            cos2Sm *
            (-3 + 4 * sinS * sinS) *
            (-3 + 4 * cos2Sm * cos2Sm)));
  return b * A * (sigma - dS);
}

const PARIS = { lat: 48.683619, lng: 2.192905 };
const STRASBOURG = { lat: 48.5734, lng: 7.7521 };

// 1. tangent plane round trip + distance vs Vincenty
{
  const en = { east: 812.4, north: -655.1 };
  const ll = eastNorthToLatLng(PARIS, en);
  const back = latLngToEastNorth(PARIS, ll);
  check(
    "tangent plane round trip",
    near(back.east, en.east, 1e-6) && near(back.north, en.north, 1e-6)
  );
  const d = vincenty(PARIS, ll);
  check(
    "tangent plane distance vs Vincenty (1 km)",
    near(d, Math.hypot(en.east, en.north), 0.005),
    `Δ=${(d - Math.hypot(en.east, en.north)).toExponential(2)} m`
  );
}

// 2. world <-> latLng round trip, axes convention
{
  const geolocation = { ...PARIS, northYawDeg: 0 };
  const north = worldToLatLng(geolocation, { x: 0, z: -100 });
  const east = worldToLatLng(geolocation, { x: 100, z: 0 });
  check(
    "yaw 0: world -Z is north",
    north.lat > PARIS.lat && near(north.lng, PARIS.lng, 1e-9)
  );
  check(
    "yaw 0: world +X is east",
    east.lng > PARIS.lng && near(east.lat, PARIS.lat, 1e-9)
  );

  const turned = { ...PARIS, northYawDeg: 90 };
  // -Z turned by +90° around +Y = -X
  const n2 = worldToLatLng(turned, { x: -100, z: 0 });
  check(
    "yaw 90: world -X is north",
    n2.lat > PARIS.lat && near(n2.lng, PARIS.lng, 1e-9)
  );

  const g = { ...PARIS, northYawDeg: 37.5 };
  const p = { x: 123.4, z: -56.7 };
  const back = latLngToWorld(g, worldToLatLng(g, p));
  check("world round trip", near(back.x, p.x, 1e-6) && near(back.z, p.z, 1e-6));
}

// 3. frame geolocation
{
  const geolocation = { ...PARIS, northYawDeg: 0 };
  const atOrigin = getFrameGeolocation(geolocation, {
    origin: [0, 0, 0],
    yawDeg: 0,
  });
  check(
    "north-up world, yaw 0 → azimuth X = 90°",
    near(atOrigin.azimuthXDeg, 90, 1e-9)
  );
  const turned = getFrameGeolocation(geolocation, {
    origin: [0, 0, 0],
    yawDeg: 90,
  });
  check("yaw 90 → X heads north (0°)", near(turned.azimuthXDeg, 0, 1e-9));

  const frame = { origin: [40, 3, -25], yawDeg: 30 };
  const target = { lat: 48.7, lng: 2.2, azimuthXDeg: 135 };
  const world = getWorldGeolocationFromFrame(target, frame);
  const back = getFrameGeolocation(world, frame);
  check(
    "frame → world → frame round trip",
    near(back.lat, target.lat, 1e-10) &&
      near(back.lng, target.lng, 1e-10) &&
      near(back.azimuthXDeg, target.azimuthXDeg, 1e-9)
  );
  // moving the frame updates its derived geolocation
  const moved = getFrameGeolocation(world, {
    origin: [140, 3, -25],
    yawDeg: 30,
  });
  const d = vincenty(back, moved);
  check(
    "frame moved by 100 m → geolocation moved by 100 m",
    near(d, 100, 0.002),
    `d=${d.toFixed(4)}`
  );
}

// 4. grid convergence vs (λ − 3°)·sin(φ0)
for (const [name, p] of [
  ["Paris", PARIS],
  ["Strasbourg", STRASBOURG],
]) {
  const epsg = getCcZoneEpsg(p.lat);
  const zoneLat = Number(epsg.slice(-2)) + 0; // 39xx → xx
  const expected = (p.lng - 3) * Math.sin((Math.round(p.lat) * Math.PI) / 180);
  const got = getCcGridConvergenceDeg(epsg, p);
  check(
    `convergence ${name}`,
    near(got, expected, 0.01) && zoneLat > 0,
    `${got.toFixed(4)}° vs ${expected.toFixed(4)}°`
  );
}

// 5. satellite captures: two neighbouring LAMBERT_CC captures
function makeCcCapture(center, halfDeg = 0.0006) {
  const corners = [
    { lat: center.lat + halfDeg, lng: center.lng - halfDeg * 1.5 },
    { lat: center.lat + halfDeg, lng: center.lng + halfDeg * 1.5 },
    { lat: center.lat - halfDeg, lng: center.lng + halfDeg * 1.5 },
    { lat: center.lat - halfDeg, lng: center.lng - halfDeg * 1.5 },
  ];
  const g = getCcCaptureGeometry({ corners, center, width: 2048 });
  return {
    meterByPx: g.meterByPx,
    geo: { mode: "LAMBERT_CC", crs: g.epsg, bbox: g.bbox },
  };
}
{
  const first = makeCcCapture(STRASBOURG);
  const geoFirst = getBaseMapGeolocation(first);
  check(
    "CC capture centre",
    near(geoFirst.centerLatLng.lat, STRASBOURG.lat, 1e-4)
  );

  // first capture at the origin, angle 0 → world geolocation
  const world = getWorldGeolocationFromBaseMap(first);
  check(
    "world north yaw = convergence of the first capture",
    near(world.northYawDeg, geoFirst.northOffsetDeg, 1e-9),
    `${world.northYawDeg.toFixed(4)}°`
  );
  const samePlacement = getBaseMapPlacementFromGeolocation(world, first);
  check(
    "first capture placed back at the origin, angle 0",
    near(samePlacement.position.x, 0, 1e-6) &&
      near(samePlacement.position.z, 0, 1e-6) &&
      (near(samePlacement.angleDeg, 0, 1e-3) ||
        near(samePlacement.angleDeg, 360, 1e-3))
  );

  // second capture 300 m further north-east
  const secondCenter = eastNorthToLatLng(STRASBOURG, { east: 200, north: 220 });
  const second = makeCcCapture(secondCenter);
  const placement = getBaseMapPlacementFromGeolocation(world, second);
  const geoSecond = getBaseMapGeolocation(second);
  const expected = vincenty(geoFirst.centerLatLng, geoSecond.centerLatLng);
  const got = Math.hypot(placement.position.x, placement.position.z);
  check(
    "second capture offset = geodesic distance",
    near(got, expected, 0.01),
    `${got.toFixed(3)} vs ${expected.toFixed(3)} m`
  );
  // both images share (almost) the same grid → near-zero relative angle,
  // and the second sits up-right of the first (x > 0, z < 0)
  const a =
    placement.angleDeg > 180 ? placement.angleDeg - 360 : placement.angleDeg;
  check(
    "second capture nearly parallel, up-right",
    Math.abs(a) < 0.01 && placement.position.x > 0 && placement.position.z < 0,
    `angle=${a.toFixed(5)}°`
  );

  // grid offset of the two bbox centres must match the world placement
  const c1 = {
    x: (first.geo.bbox.minx + first.geo.bbox.maxx) / 2,
    y: (first.geo.bbox.miny + first.geo.bbox.maxy) / 2,
  };
  const c2 = {
    x: (second.geo.bbox.minx + second.geo.bbox.maxx) / 2,
    y: (second.geo.bbox.miny + second.geo.bbox.maxy) / 2,
  };
  check(
    "world placement matches the CC grid offset",
    near(placement.position.x, c2.x - c1.x, 0.05) &&
      near(-placement.position.z, c2.y - c1.y, 0.05),
    `dx=${(placement.position.x - (c2.x - c1.x)).toFixed(4)} dz=${(-placement.position.z - (c2.y - c1.y)).toFixed(4)}`
  );
}

// 6. MERCATOR + latLng anchor
{
  const R = 6378137;
  const mx = (PARIS.lng * Math.PI * R) / 180;
  const my = R * Math.log(Math.tan(Math.PI / 4 + (PARIS.lat * Math.PI) / 360));
  const g = getBaseMapGeolocation({
    geo: {
      mode: "MERCATOR",
      crs: "EPSG:3857",
      bbox: { minx: mx - 50, miny: my - 50, maxx: mx + 50, maxy: my + 50 },
    },
  });
  check(
    "MERCATOR centre",
    near(g.centerLatLng.lat, PARIS.lat, 1e-7) &&
      near(g.centerLatLng.lng, PARIS.lng, 1e-7) &&
      g.northOffsetDeg === 0
  );

  const anchored = getBaseMapGeolocation({
    latLng: { ...PARIS, x: 0, y: 0 },
    meterByPx: 0.1,
    image: { imageSize: { width: 2000, height: 1000 } },
  });
  const en = latLngToEastNorth(PARIS, anchored.centerLatLng);
  check(
    "top-left anchor → centre 100 m east, 50 m south",
    near(en.east, 100, 1e-6) && near(en.north, -50, 1e-6)
  );

  check(
    "screen-pixel anchor ignored",
    getBaseMapGeolocation({
      latLng: { ...PARIS, x: 640, y: 380 },
      meterByPx: 0.1,
      image: { imageSize: { width: 2000, height: 1000 } },
    }) === null
  );
  check(
    "no geolocation → null",
    getBaseMapGeolocation({ meterByPx: 0.1 }) === null &&
      getWorldGeolocationFromBaseMap({
        orientation: "VERTICAL",
        ...makeCcCapture(PARIS),
      }) === null
  );
}

// 7. position of a WGS84 point on a base map
{
  const anchored = {
    latLng: { ...PARIS, x: 0, y: 0 },
    meterByPx: 0.1,
    image: { imageSize: { width: 2000, height: 1000 } },
  };
  const target = eastNorthToLatLng(PARIS, { east: 50, north: -20 });
  const p = getLatLngPositionOnBaseMap(anchored, target, null);
  check(
    "anchored base map: 50 m east, 20 m south of the top-left corner",
    near(p.xNorm, 0.25, 1e-6) && near(p.yNorm, 0.2, 1e-6) && p.isInside,
    `x=${p.xNorm} y=${p.yNorm}`
  );
  const outside = getLatLngPositionOnBaseMap(
    anchored,
    eastNorthToLatLng(PARIS, { east: -5, north: 0 }),
    null
  );
  check("point west of the image → outside", outside.isInside === false);

  // plain plan placed in a geolocated world frame
  const world = { ...PARIS, northYawDeg: 30 };
  const plan = {
    meterByPx: 0.05,
    image: { imageSize: { width: 4000, height: 3000 } },
    position: { x: 10, y: 0, z: 5 },
    angleDeg: 70,
  };
  const xN = 0.8;
  const yN = 0.3;
  const right = (xN - 0.5) * 4000 * 0.05;
  const up = (0.5 - yN) * 3000 * 0.05;
  const a = (70 * Math.PI) / 180;
  const point = {
    x: 10 + right * Math.cos(a) - up * Math.sin(a),
    z: 5 - right * Math.sin(a) - up * Math.cos(a),
  };
  const q = getLatLngPositionOnBaseMap(
    plan,
    worldToLatLng(world, point),
    world
  );
  check(
    "placed plan: world point → image position",
    near(q.xNorm, xN, 1e-6) && near(q.yNorm, yN, 1e-6) && q.isInside,
    `x=${q.xNorm} y=${q.yNorm}`
  );
  check(
    "no geolocation at all → null",
    getLatLngPositionOnBaseMap(plan, PARIS, null) === null &&
      getLatLngPositionOnBaseMap(
        { ...plan, orientation: "VERTICAL" },
        PARIS,
        world
      ) === null
  );
}

// 8. EXIF GPS reader
{
  // JPEG: SOI + APP1 "Exif\0\0" + big-endian TIFF with a GPS IFD.
  function makeJpegWithGps({ latRef, lat, lngRef, lng }) {
    const tiff = new DataView(new ArrayBuffer(128));
    tiff.setUint16(0, 0x4d4d);
    tiff.setUint16(2, 0x2a);
    tiff.setUint32(4, 8);
    // IFD0: 1 entry → GPS IFD pointer at 26
    tiff.setUint16(8, 1);
    tiff.setUint16(10, 0x8825);
    tiff.setUint16(12, 4);
    tiff.setUint32(14, 1);
    tiff.setUint32(18, 26);
    // GPS IFD: 4 entries (2 + 4 * 12 + 4 = 54 bytes) → data at 80
    tiff.setUint16(26, 4);
    const entry = (i, tag, type, count, write) => {
      const e = 28 + 12 * i;
      tiff.setUint16(e, tag);
      tiff.setUint16(e + 2, type);
      tiff.setUint32(e + 4, count);
      write(e + 8);
    };
    const dms = (offset, [d, m, sec]) => {
      [
        [d, 1],
        [m, 1],
        [Math.round(sec * 1000), 1000],
      ].forEach(([num, den], i) => {
        tiff.setUint32(offset + 8 * i, num);
        tiff.setUint32(offset + 8 * i + 4, den);
      });
    };
    entry(0, 1, 2, 2, (o) => tiff.setUint8(o, latRef.charCodeAt(0)));
    entry(1, 2, 5, 3, (o) => tiff.setUint32(o, 80));
    entry(2, 3, 2, 2, (o) => tiff.setUint8(o, lngRef.charCodeAt(0)));
    entry(3, 4, 5, 3, (o) => tiff.setUint32(o, 104));
    dms(80, lat);
    dms(104, lng);

    const bytes = new Uint8Array(4 + 2 + 6 + 128 + 2);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, 0xffd8);
    view.setUint16(2, 0xffe1);
    view.setUint16(4, 2 + 6 + 128);
    view.setUint32(6, 0x45786966);
    view.setUint16(10, 0);
    bytes.set(new Uint8Array(tiff.buffer), 12);
    view.setUint16(140, 0xffd9);
    return bytes.buffer;
  }

  // Same TIFF block carried by the eXIf chunk of a PNG, after an IHDR.
  function makePngWithGps(args) {
    const tiff = new Uint8Array(makeJpegWithGps(args)).slice(12, 140);
    const bytes = new Uint8Array(8 + 25 + 12 + 128 + 12);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x89504e47);
    view.setUint32(4, 0x0d0a1a0a);
    view.setUint32(8, 13);
    view.setUint32(12, 0x49484452); // IHDR
    view.setUint32(33, 128);
    view.setUint32(37, 0x65584966); // eXIf
    bytes.set(tiff, 41);
    view.setUint32(177, 0x49454e44); // IEND
    return bytes.buffer;
  }
  const pngGps = readExifGpsFromBuffer(
    makePngWithGps({
      latRef: "S",
      lat: [33, 30, 0],
      lngRef: "E",
      lng: [151, 15, 0],
    })
  );
  check(
    "EXIF GPS: PNG eXIf chunk, S / E",
    pngGps && near(pngGps.lat, -33.5, 1e-9) && near(pngGps.lng, 151.25, 1e-9),
    JSON.stringify(pngGps)
  );

  const gps = readExifGpsFromBuffer(
    makeJpegWithGps({
      latRef: "N",
      lat: [48, 41, 1.028],
      lngRef: "W",
      lng: [2, 11, 34.458],
    })
  );
  check(
    "EXIF GPS: N / W degrees-minutes-seconds",
    gps &&
      near(gps.lat, 48 + 41 / 60 + 1.028 / 3600, 1e-9) &&
      near(gps.lng, -(2 + 11 / 60 + 34.458 / 3600), 1e-9),
    JSON.stringify(gps)
  );
  check(
    "EXIF GPS: all-zero block and non-JPEG → null",
    readExifGpsFromBuffer(
      makeJpegWithGps({
        latRef: "N",
        lat: [0, 0, 0],
        lngRef: "E",
        lng: [0, 0, 0],
      })
    ) === null && readExifGpsFromBuffer(new ArrayBuffer(16)) === null
  );
}

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
