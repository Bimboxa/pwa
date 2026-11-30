// Pure: relative imports only, so it runs under `node --test`.

/**
 * Body of one level-2 section of a markdown document: from its `## heading`
 * line (included) to the next `## ` line (excluded), sub-sections included.
 *
 * @param {string} markdown
 * @param {string} heading - text of the heading, without the `## `
 * @returns {string|null} null when the document has no such section
 */
export default function extractMarkdownSection(markdown, heading) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n").trim();
}
