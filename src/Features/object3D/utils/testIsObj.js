// A Wavefront .obj File. Browsers usually report an empty MIME type for it,
// so the extension is the only reliable test.
export default function testIsObj(file) {
  if (!file) return false;
  const name = file.name || "";
  return name.toLowerCase().endsWith(".obj");
}
