// Offset of the TIFF header holding the EXIF data inside a DataView:
// - JPEG: the payload of the APP1 segment starting with "Exif\0\0";
// - PNG: the data of the "eXIf" chunk (it may sit after the pixel data, so
//   the WHOLE file is needed);
// - bare TIFF: 0.
// WebP and HEIC return null. Callers wrap the call in a try / catch
// (a truncated buffer makes DataView throw).
export default function findExifTiffOffset(view) {
  // JPEG: SOI then segments; the Exif APP1 payload starts with "Exif\0\0".
  if (view.byteLength >= 4 && view.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) return null;
      const marker = view.getUint8(offset + 1);
      if (
        marker === 0xd8 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        offset += 2; // standalone markers
        continue;
      }
      if (marker === 0xda || marker === 0xd9) return null; // image data / EOI
      const length = view.getUint16(offset + 2);
      if (marker === 0xe1 && offset + 10 <= view.byteLength) {
        if (
          view.getUint32(offset + 4) === 0x45786966 && // "Exif"
          view.getUint16(offset + 8) === 0
        ) {
          return offset + 10;
        }
      }
      offset += 2 + length;
    }
    return null;
  }
  // PNG: signature then chunks (length, type, data, crc).
  if (
    view.byteLength >= 8 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a
  ) {
    let offset = 8;
    while (offset + 8 <= view.byteLength) {
      const length = view.getUint32(offset);
      const type = view.getUint32(offset + 4);
      if (type === 0x65584966) return offset + 8; // "eXIf"
      if (type === 0x49454e44) return null; // "IEND"
      offset += 12 + length;
    }
    return null;
  }
  // Bare TIFF.
  const bo = view.byteLength >= 2 ? view.getUint16(0) : 0;
  return bo === 0x4949 || bo === 0x4d4d ? 0 : null;
}
