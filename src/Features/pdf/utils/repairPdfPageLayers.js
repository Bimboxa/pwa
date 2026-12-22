import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef } from "pdf-lib";

// Single-page PDF resources extracted before the layers fix of
// ensurePdfPageResourcesService hold every layer (optional content group)
// twice: the copies the page content points at, and the copies listed by the
// catalog (/OCProperties). pdf.js only knows the listed ones, so the page
// had no layer name and its layers hidden by default were drawn.
//
// Returns the bytes of the same PDF with the catalog listing the groups of
// the page (matched by name) — or `arrayBuffer` itself when there is nothing
// to repair or the PDF cannot be rewritten.

const OC_PROPERTIES = PDFName.of("OCProperties");
const OCGS = PDFName.of("OCGs");
const TYPE = PDFName.of("Type");
const OCG = PDFName.of("OCG");
const NAME = PDFName.of("Name");

const getGroupName = (dict) => {
  const name = dict.lookup(NAME);
  return name?.decodeText?.() ?? name?.asString?.() ?? null;
};

export default async function repairPdfPageLayers(arrayBuffer) {
  try {
    // cheap test: a PDF without optional content is left alone
    const doc = await PDFDocument.load(arrayBuffer, {
      ignoreEncryption: true,
      throwOnInvalidObject: false,
      updateMetadata: false,
    });
    const ocProperties = doc.catalog.lookup(OC_PROPERTIES);
    const listed = ocProperties?.lookup?.(OCGS);
    if (!(listed instanceof PDFArray)) return arrayBuffer;

    const listedRefs = new Set(
      listed.asArray().filter((item) => item instanceof PDFRef)
    );
    // groups of the file the catalog does not list, by name
    const orphanByName = new Map();
    for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFDict) || listedRefs.has(ref)) continue;
      if (object.get(TYPE) !== OCG) continue;
      const name = getGroupName(object);
      if (name != null && !orphanByName.has(name)) orphanByName.set(name, ref);
    }
    if (!orphanByName.size) return arrayBuffer;

    // listed group → the group of the page with the same name
    const replacement = new Map();
    for (const ref of listedRefs) {
      const group = doc.context.lookup(ref);
      const name = group instanceof PDFDict ? getGroupName(group) : null;
      const twin = name != null ? orphanByName.get(name) : null;
      if (twin) replacement.set(ref, twin);
    }
    if (!replacement.size) return arrayBuffer;

    // every reference of the optional content properties (lists, order
    // tree, on / off / locked, configurations)
    const visited = new Set();
    const swap = (value) => {
      if (value instanceof PDFRef) {
        if (replacement.has(value)) return replacement.get(value);
        const target = doc.context.lookup(value);
        if (target instanceof PDFDict && target.get(TYPE) === OCG) return value;
        walk(target);
        return value;
      }
      walk(value);
      return value;
    };
    const walk = (container) => {
      if (visited.has(container)) return;
      if (container instanceof PDFArray) {
        visited.add(container);
        for (let i = 0; i < container.size(); i++)
          container.set(i, swap(container.get(i)));
      } else if (container instanceof PDFDict) {
        visited.add(container);
        for (const [key, value] of container.entries())
          container.set(key, swap(value));
      }
    };
    walk(ocProperties);

    const saved = await doc.save({ useObjectStreams: false });
    return saved.buffer.slice(
      saved.byteOffset,
      saved.byteOffset + saved.byteLength
    );
  } catch (e) {
    console.warn("[pdf] layers repair skipped", e);
    return arrayBuffer;
  }
}
