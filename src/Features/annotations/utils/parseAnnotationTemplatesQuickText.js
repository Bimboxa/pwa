import {
  QUICK_TEXT_OTHER_CODE,
  QUICK_TEXT_SHAPE_CODES,
} from "../constants/quickTextShapeCodes";

// ---------------------------------------------------------------------------
// parseAnnotationTemplatesQuickText — text of the « Saisie rapide » tab → one
// item per line:
//
//   { lineIndex, kind: "GROUP" | "TEMPLATE" | "BLANK", ref, code, label,
//     groupLabel, error }
//
//   Ouvrages                  ← GROUP: a line without dash, [n] nor (CODE)
//   - [1] (L) Mur ép. 20cm    ← TEMPLATE, existing one (ref 1)
//   - (S) Dalle               ← TEMPLATE, new one
//                             ← BLANK: ends the group
//   - (PC) Carottage          ← TEMPLATE without group
//
// The leading dash is optional as soon as the line has a [n] or a (CODE).
// Codes are case-insensitive. `ref` validity is checked later, against the
// existing templates (buildAnnotationTemplatesQuickTextDiff).
// ---------------------------------------------------------------------------

const LINE_REGEX =
  /^\s*([-*•]\s*)?(?:\[\s*(\d+)\s*\]\s*)?(?:\(([^)]*)\)\s*)?(.*)$/;

export default function parseAnnotationTemplatesQuickText(text) {
  const lines = (text ?? "").split("\n");
  let groupLabel = "";

  return lines.map((rawLine, lineIndex) => {
    if (!rawLine.trim()) {
      groupLabel = "";
      return { lineIndex, kind: "BLANK" };
    }

    const [, dash, refS, codeS, rest] = rawLine.match(LINE_REGEX);
    const isTemplate =
      Boolean(dash) || refS !== undefined || codeS !== undefined;

    if (!isTemplate) {
      groupLabel = rawLine.trim();
      return { lineIndex, kind: "GROUP", label: groupLabel };
    }

    const ref = refS !== undefined ? Number(refS) : null;
    const code = codeS !== undefined ? codeS.trim().toUpperCase() : null;
    const label = rest.trim();

    let error = null;
    if (!label) error = "libellé manquant";
    else if (ref === null) {
      // new template: a known shape code is required
      if (!code) error = "code de forme manquant";
      else if (code === QUICK_TEXT_OTHER_CODE || !QUICK_TEXT_SHAPE_CODES[code])
        error = `code inconnu (${code})`;
    }

    return { lineIndex, kind: "TEMPLATE", ref, code, label, groupLabel, error };
  });
}
