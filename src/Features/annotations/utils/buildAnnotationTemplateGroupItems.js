import normalizeGroupLabel from "./normalizeGroupLabel";

// ---------------------------------------------------------------------------
// buildAnnotationTemplateGroupItems — flat, sortable item list of a listing's
// templates with explicit group bounds:
//
//   { isGroupHeader, id: "group:KEY", groupKey, groupLabel, templates, isEmpty }
//   ...the group's templates (as is)
//   { isGroupEnd, id: "group-end:KEY", groupKey, isEmpty, showDivider }
//
// The header / end pair makes the membership of a dropped template
// unambiguous: it belongs to the group when it lands between the two.
//
// `templates` must already be sorted (sortAnnotationTemplatesByOrder).
// `groups` is the listing registry (`listing.annotationTemplateGroups`,
// [{ label, orderIndex }]): it only positions the groups that have no
// template (the others follow their first member).
// ---------------------------------------------------------------------------

export const GROUP_HEADER_ID_PREFIX = "group:";
export const GROUP_END_ID_PREFIX = "group-end:";

export default function buildAnnotationTemplateGroupItems(
  templates,
  groups,
  { includeEmptyGroups = true } = {}
) {
  // blocks: one per ungrouped template, one per group

  const blocks = [];
  const blockByKey = new Map();

  for (const template of templates ?? []) {
    if (!template) continue;
    const label = template.groupLabel?.trim() || "";
    const key = normalizeGroupLabel(label);
    if (!key) {
      blocks.push({ template, orderKey: template.orderIndex ?? null });
      continue;
    }
    let block = blockByKey.get(key);
    if (!block) {
      block = {
        key,
        label,
        templates: [],
        orderKey: template.orderIndex ?? null,
      };
      blockByKey.set(key, block);
      blocks.push(block);
    }
    block.templates.push(template);
  }

  // empty groups, positioned by their registry orderIndex

  if (includeEmptyGroups) {
    const emptyGroups = (groups ?? [])
      .filter((g) => g?.label?.trim())
      .map((g) => ({
        key: normalizeGroupLabel(g.label),
        label: g.label.trim(),
        templates: [],
        orderKey: g.orderIndex ?? null,
      }))
      .sort((a, b) => compareOrderKeys(a.orderKey, b.orderKey));

    for (const group of emptyGroups) {
      if (blockByKey.has(group.key)) continue;
      blockByKey.set(group.key, group);
      const insertAt =
        group.orderKey === null
          ? -1
          : blocks.findIndex(
              (b) => compareOrderKeys(b.orderKey, group.orderKey) > 0
            );
      if (insertAt === -1) blocks.push(group);
      else blocks.splice(insertAt, 0, group);
    }
  }

  // flat items

  const items = [];
  blocks.forEach((block, idx) => {
    if (block.template) {
      items.push(block.template);
      return;
    }
    const isEmpty = block.templates.length === 0;
    const nextBlock = blocks[idx + 1];
    items.push({
      isGroupHeader: true,
      id: GROUP_HEADER_ID_PREFIX + block.key,
      groupKey: block.key,
      groupLabel: block.label,
      templates: block.templates,
      isEmpty,
    });
    items.push(...block.templates);
    items.push({
      isGroupEnd: true,
      id: GROUP_END_ID_PREFIX + block.key,
      groupKey: block.key,
      isEmpty,
      // An ungrouped template follows: the line tells it apart from the group.
      showDivider: Boolean(nextBlock?.template),
    });
  });

  return items;
}

// Fractional-indexing keys compare byte-wise; a missing key sorts last.
function compareOrderKeys(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return a < b ? -1 : 1;
}
