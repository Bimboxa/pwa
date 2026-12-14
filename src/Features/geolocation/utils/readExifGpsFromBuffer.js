import findExifTiffOffset from "../../images/utils/findExifTiffOffset.js";

// Minimal EXIF reader for the GPS position of a photo: { lat, lng } in
// decimal degrees (WGS84), or null. JPEG (APP1 Exif segment), PNG (eXIf
// chunk) and bare TIFF buffers only — WebP and HEIC return null. Never
// throws: any malformed structure -> null. In a JPEG the EXIF block sits at
// the start of the file, so the first bytes are enough (EXIF_HEAD_BYTES); a
// PNG needs the whole file.

const TAG_GPS_IFD = 0x8825;
const TAG_LAT_REF = 0x0001;
const TAG_LAT = 0x0002;
const TAG_LNG_REF = 0x0003;
const TAG_LNG = 0x0004;

const TYPE_ASCII = 2;
const TYPE_RATIONAL = 5;

// An APP1 segment is at most 64 KB; a margin covers the segments before it.
export const EXIF_HEAD_BYTES = 256 * 1024;

export default function readExifGpsFromBuffer(arrayBuffer) {
  try {
    const view = new DataView(arrayBuffer);
    const tiff = findExifTiffOffset(view);
    if (tiff == null || tiff + 8 > view.byteLength) return null;
    const bo = view.getUint16(tiff);
    const le = bo === 0x4949;
    if (!le && bo !== 0x4d4d) return null;
    const u16 = (o) => view.getUint16(o, le);
    const u32 = (o) => view.getUint32(o, le);
    if (u16(tiff + 2) !== 0x2a) return null;

    const readIfd = (ifdOffset) => {
      const base = tiff + ifdOffset;
      if (base + 2 > view.byteLength) return null;
      const count = u16(base);
      const entries = {};
      for (let i = 0; i < count; i++) {
        const e = base + 2 + 12 * i;
        if (e + 12 > view.byteLength) break;
        entries[u16(e)] = { type: u16(e + 2), count: u32(e + 4), at: e + 8 };
      }
      return entries;
    };

    const gpsPtr = readIfd(u32(tiff + 4))?.[TAG_GPS_IFD];
    if (!gpsPtr) return null;
    const gps = readIfd(u32(gpsPtr.at));
    if (!gps) return null;

    // Degrees, minutes, seconds as 3 rationals stored out of the entry.
    const readDms = (entry) => {
      if (!entry || entry.type !== TYPE_RATIONAL || entry.count !== 3)
        return null;
      const base = tiff + u32(entry.at);
      const parts = [0, 1, 2].map((i) => {
        const den = u32(base + 8 * i + 4);
        return den === 0 ? NaN : u32(base + 8 * i) / den;
      });
      if (!parts.every(Number.isFinite)) return null;
      return parts[0] + parts[1] / 60 + parts[2] / 3600;
    };
    // 1 letter + NUL: the value is stored inline in the entry.
    const readRef = (entry) =>
      entry && entry.type === TYPE_ASCII
        ? String.fromCharCode(view.getUint8(entry.at)).toUpperCase()
        : null;

    const latAbs = readDms(gps[TAG_LAT]);
    const lngAbs = readDms(gps[TAG_LNG]);
    if (latAbs == null || lngAbs == null) return null;
    const lat = readRef(gps[TAG_LAT_REF]) === "S" ? -latAbs : latAbs;
    const lng = readRef(gps[TAG_LNG_REF]) === "W" ? -lngAbs : lngAbs;

    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    // Cameras without a fix write an all-zero GPS block.
    if (lat === 0 && lng === 0) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}
