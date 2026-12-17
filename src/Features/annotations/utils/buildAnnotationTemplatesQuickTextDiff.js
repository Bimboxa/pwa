import { generateNKeysBetween } from "fractional-indexing";

import {
  QUICK_TEXT_SHAPE_CODES,
  getQuickTextCodeForTemplate,
} from "../constants/quickTextShapeCodes";

import buildQuickTextAnnotationTemplate from "./buildQuickTextAnnotationTemplate";
import normalizeGroupLabel from "./normalizeGroupLabel";

// ---------------------------------------------------------------------------
// buildAnnotationTemplatesQuickTextDiff — what saving the « Saisie rapide »
// text changes in the listing. Pure.
//
//   lines       parseAnnotationTemplatesQuickText(text)
//   lineColors  colour picked for each line (by line index, null = none)
//   lineTools   default tool of each line (by line index, null = no choice —
//               resolveQuickTextLineTool)
//   templates   live templates of the listing when the text was generated,
//               sorted (sortAnnotationTemplatesByOrder)
//   groups      listing registry (`listing.annotationTemplateGroups`)
//   refToId     `[n]` → template id (serializeAnnotationTemplatesToQuickText)
//
// Rules:
// - a line without `[n]` creates a template;
// - a `[n]` line updates its template: label, group, colour, default tool,
//   position. Its shape code is not applied (warning when it was edited) —
//   but the code that follows the default tool: (L) ↔ (B);
// - nothing is deleted: a template whose line was removed is left as is, at
//   the same place.
//
// Returns { toCreate, toUpdate, nextGroups, errors, warnings, counts,
// hasChanges }: `toCreate` are full drafts with their `orderIndex` (no id),
// `toUpdate` are `{ id, ...changedFields }`, `nextGroups` is the registry to
// save, `errors` / `warnings` are `{ lineIndex, message }`.
// ---------------------------------------------------------------------------

const sameColor = (a, b) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

export default function buildAnnotationTemplatesQuickTextDiff({
  lines,
  lineColors,
  lineTools,
  templates,
  groups,
  refToId,
}) {
  const _templates = templates ?? [];
  const _groups = groups ?? [];
  const errors = [];
  const warnings = [];
  const counts = {
    created: 0,
    renamed: 0,
    regrouped: 0,
    recolored: 0,
    retooled: 0,
    groupsCreated: 0,
    reordered: false,
  };

  const templateById = new Map(_templates.map((t) => [t.id, t]));

  // label shown for each existing group (its first template, else the registry)
  const displayLabelByKey = new Map();
  const previousCountByKey = new Map();
  for (const template of _templates) {
    const key = normalizeGroupLabel(template.groupLabel);
    if (!key) continue;
    if (!displayLabelByKey.has(key))
      displayLabelByKey.set(key, template.groupLabel.trim());
    previousCountByKey.set(key, (previousCountByKey.get(key) ?? 0) + 1);
  }
  const registryByKey = new Map();
  for (const group of _groups) {
    const key = normalizeGroupLabel(group?.label);
    if (!key) continue;
    registryByKey.set(key, group);
    if (!displayLabelByKey.has(key))
      displayLabelByKey.set(key, group.label.trim());
  }

  // 1. sequence of the text: templates (existing / new) and group headers

  const entries = [];
  const textLabelByKey = new Map(); // groups of the text: key → label
  const seenIds = new Set();

  for (const line of lines ?? []) {
    if (line.kind === "GROUP") {
      const key = normalizeGroupLabel(line.label);
      if (!textLabelByKey.has(key)) {
        textLabelByKey.set(key, line.label);
        entries.push({ kind: "group", key, label: line.label });
      }
      continue;
    }
    if (line.kind !== "TEMPLATE") continue;
    if (line.error) {
      errors.push({ lineIndex: line.lineIndex, message: line.error });
      continue;
    }

    const groupKey = normalizeGroupLabel(line.groupLabel);
    const groupLabel = groupKey ? textLabelByKey.get(groupKey) : "";
    const color = lineColors?.[line.lineIndex] ?? null;
    const tool = lineTools?.[line.lineIndex] ?? null;

    // new template

    if (line.ref === null) {
      const draft = buildQuickTextAnnotationTemplate({
        code: line.code,
        label: line.label,
        groupLabel,
        color,
        defaultTool: tool,
      });
      entries.push({ kind: "new", draft, groupKey, isNew: true });
      counts.created += 1;
      continue;
    }

    // existing template

    const template = templateById.get(refToId?.[line.ref]);
    if (!template) {
      errors.push({
        lineIndex: line.lineIndex,
        message: `référence [${line.ref}] inconnue`,
      });
      continue;
    }
    if (seenIds.has(template.id)) {
      errors.push({
        lineIndex: line.lineIndex,
        message: `référence [${line.ref}] en double`,
      });
      continue;
    }
    seenIds.add(template.id);

    const fields = {};

    if (line.label !== (template.label ?? "").trim()) {
      fields.label = line.label;
      counts.renamed += 1;
    }

    const templateGroupKey = normalizeGroupLabel(template.groupLabel);
    if (templateGroupKey !== groupKey) {
      fields.groupLabel = groupLabel;
      counts.regrouped += 1;
    } else if (
      groupKey &&
      groupLabel !== displayLabelByKey.get(groupKey) &&
      groupLabel !== template.groupLabel
    ) {
      // same group, written differently (case / spaces): the new writing wins
      fields.groupLabel = groupLabel;
    }

    const code = getQuickTextCodeForTemplate(template);
    const config = QUICK_TEXT_SHAPE_CODES[code];
    if (config && color) {
      const [mainField, ...otherFields] = config.colorFields;
      const previousColor = template[mainField];
      if (!sameColor(color, previousColor)) {
        fields[mainField] = color;
        // the other colour props follow when they were the same colour
        otherFields.forEach((field) => {
          if (!template[field] || sameColor(template[field], previousColor))
            fields[field] = color;
        });
        counts.recolored += 1;
      }
    }

    // default tool: only one of the tools offered for the code (the
    // template may have another one, left as is)
    let nextCode = code;
    if (
      tool &&
      config?.toolKeys?.includes(tool) &&
      tool !== (template.defaultTool ?? config.defaultToolKey)
    ) {
      fields.defaultTool = tool;
      counts.retooled += 1;
      nextCode = getQuickTextCodeForTemplate({
        ...template,
        defaultTool: tool,
      });
    }

    if (line.code && line.code !== nextCode) {
      warnings.push({
        lineIndex: line.lineIndex,
        message: `la forme d'un gabarit existant ne se modifie pas ici, (${nextCode}) est conservé`,
      });
    }

    entries.push({
      kind: "existing",
      id: template.id,
      fields,
      groupKey,
      currentKey: template.orderIndex ?? null,
    });
  }

  // 2. templates whose line was removed: kept, right after the template that
  // preceded them

  _templates.forEach((template, index) => {
    if (seenIds.has(template.id)) return;
    const entry = {
      kind: "absent",
      id: template.id,
      fields: {},
      groupKey: normalizeGroupLabel(template.groupLabel),
      currentKey: template.orderIndex ?? null,
    };
    const previousId = _templates[index - 1]?.id;
    const previousAt = previousId
      ? entries.findIndex((e) => e.id === previousId)
      : -1;
    if (previousId && previousAt === -1) entries.push(entry);
    else entries.splice(previousAt + 1, 0, entry);
  });

  // 3. group headers: only the groups left without template are positioned
  // (through the registry) — the others follow their first template

  const finalCountByKey = new Map();
  for (const entry of entries) {
    if (entry.kind === "group" || !entry.groupKey) continue;
    finalCountByKey.set(
      entry.groupKey,
      (finalCountByKey.get(entry.groupKey) ?? 0) + 1
    );
  }
  const sequence = entries.filter((entry) => {
    if (entry.kind !== "group") return true;
    if (finalCountByKey.get(entry.key)) return false;
    const registered = registryByKey.get(entry.key);
    if (registered?.orderIndex) entry.currentKey = registered.orderIndex;
    else entry.isNew = true;
    return true;
  });

  // 4. order keys: the existing ones are kept when the text follows them
  // (new items get keys in between), else every key is generated again

  const orderKeys = computeOrderKeys(sequence);
  sequence.forEach((entry, index) => {
    const orderIndex = orderKeys[index];
    if (entry.kind === "new") entry.draft.orderIndex = orderIndex;
    else if (entry.kind === "group") entry.orderIndex = orderIndex;
    else if (orderIndex !== entry.currentKey)
      entry.fields.orderIndex = orderIndex;
  });

  const previousOrder = _templates
    .filter((t) => seenIds.has(t.id))
    .map((t) => t.id);
  const nextOrder = sequence
    .filter((e) => e.kind === "existing")
    .map((e) => e.id);
  counts.reordered = previousOrder.join("|") !== nextOrder.join("|");

  // 5. group registry

  const emptyGroupByKey = new Map(
    sequence.filter((e) => e.kind === "group").map((e) => [e.key, e])
  );
  const nextGroups = [];
  for (const group of _groups) {
    const key = normalizeGroupLabel(group?.label);
    if (textLabelByKey.has(key)) {
      nextGroups.push({
        label: textLabelByKey.get(key),
        orderIndex:
          emptyGroupByKey.get(key)?.orderIndex ?? group.orderIndex ?? null,
      });
    } else if (previousCountByKey.get(key) && !finalCountByKey.get(key)) {
      // emptied by the text (its templates moved to another group): dropped
    } else {
      nextGroups.push({
        label: group.label,
        orderIndex: group.orderIndex ?? null,
      });
    }
  }
  for (const [key, entry] of emptyGroupByKey) {
    if (!registryByKey.has(key))
      nextGroups.push({ label: entry.label, orderIndex: entry.orderIndex });
  }
  const previousGroups = _groups.map(({ label, orderIndex }) => ({
    label,
    orderIndex: orderIndex ?? null,
  }));
  const groupsChanged =
    JSON.stringify(previousGroups) !== JSON.stringify(nextGroups);

  for (const key of textLabelByKey.keys()) {
    if (!displayLabelByKey.has(key)) counts.groupsCreated += 1;
  }

  // result

  const toCreate = sequence.filter((e) => e.kind === "new").map((e) => e.draft);
  const toUpdate = sequence
    .filter((e) => e.fields && Object.keys(e.fields).length > 0)
    .map((e) => ({ id: e.id, ...e.fields }));

  return {
    toCreate,
    toUpdate,
    nextGroups,
    errors,
    warnings,
    counts,
    hasChanges: toCreate.length > 0 || toUpdate.length > 0 || groupsChanged,
  };
}

// Order key of each entry of the sequence. Entries with `isNew` have no key
// yet; the others carry their `currentKey`.
function computeOrderKeys(sequence) {
  const count = sequence.length;
  if (count === 0) return [];

  const kept = sequence.filter((entry) => !entry.isNew);
  const canKeep = kept.every(
    (entry, index) =>
      entry.currentKey &&
      (index === 0 || kept[index - 1].currentKey < entry.currentKey)
  );

  if (canKeep) {
    try {
      const keys = new Array(count);
      let index = 0;
      let previousKey = null;
      while (index < count) {
        if (!sequence[index].isNew) {
          previousKey = keys[index] = sequence[index].currentKey;
          index += 1;
          continue;
        }
        // run of new entries between two kept keys
        let end = index;
        while (end < count && sequence[end].isNew) end += 1;
        const nextKey = end < count ? sequence[end].currentKey : null;
        generateNKeysBetween(previousKey, nextKey, end - index).forEach(
          (key, offset) => (keys[index + offset] = key)
        );
        index = end;
      }
      return keys;
    } catch {
      // legacy / invalid key: every key is generated again
    }
  }

  return generateNKeysBetween(null, null, count);
}
