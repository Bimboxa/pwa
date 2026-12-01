import { generateKeyBetween } from "fractional-indexing";
import { arrayMove } from "@dnd-kit/sortable";

import normalizeGroupLabel from "./normalizeGroupLabel";

// ---------------------------------------------------------------------------
// computeAnnotationTemplatesReorder — pure drop resolution on the flat item
// list of buildAnnotationTemplateGroupItems.
//
// - Dragging a group header moves the whole group (header, templates, end)
//   around the block of `over` (a group or an ungrouped template).
// - Dragging a template moves that template only (dnd-kit arrayMove
//   semantics). It joins the group it lands in (between a header and its end)
//   and leaves its group when it lands outside.
//
// Returns null when nothing changes, else:
//   {
//     templateUpdates: [{ id, orderIndex?, groupLabel? }],  // changed fields only
//     groups: [{ label, orderIndex }],                      // every group, in order
//   }
// ---------------------------------------------------------------------------

export default function computeAnnotationTemplatesReorder(
  items,
  activeId,
  overId
) {
  if (!items?.length || activeId === overId) return null;

  const fromIndex = items.findIndex((item) => item.id === activeId);
  const toIndex = items.findIndex((item) => item.id === overId);
  if (fromIndex === -1 || toIndex === -1) return null;

  const active = items[fromIndex];
  if (active.isGroupEnd) return null;

  let newItems;
  if (active.isGroupHeader) {
    const { blocks, blockIndexByItemIndex } = getBlocks(items);
    const fromBlock = blockIndexByItemIndex[fromIndex];
    const toBlock = blockIndexByItemIndex[toIndex];
    if (fromBlock === toBlock) return null;
    newItems = arrayMove(blocks, fromBlock, toBlock).flat();
  } else {
    newItems = arrayMove(items, fromIndex, toIndex);
  }

  // new keys + group membership, in the new order

  const templateUpdates = [];
  const groups = [];
  let currentGroup = null;
  let lastKey = null;

  for (const item of newItems) {
    if (item.isGroupEnd) {
      currentGroup = null;
      continue;
    }
    const orderIndex = generateKeyBetween(lastKey, null);
    lastKey = orderIndex;

    if (item.isGroupHeader) {
      currentGroup = item;
      groups.push({ label: item.groupLabel, orderIndex });
      continue;
    }

    const update = { id: item.id };
    if (item.orderIndex !== orderIndex) update.orderIndex = orderIndex;
    const groupKey = currentGroup?.groupKey ?? "";
    if (normalizeGroupLabel(item.groupLabel) !== groupKey) {
      update.groupLabel = currentGroup?.groupLabel ?? "";
    }
    if (Object.keys(update).length > 1) templateUpdates.push(update);
  }

  return { templateUpdates, groups };
}

// Top-level blocks of the flat list: [header, ...templates, end] per group,
// [template] per ungrouped template.
function getBlocks(items) {
  const blocks = [];
  const blockIndexByItemIndex = [];
  let groupBlock = null;

  items.forEach((item, index) => {
    if (item.isGroupHeader) {
      groupBlock = [item];
      blocks.push(groupBlock);
    } else if (groupBlock) {
      groupBlock.push(item);
    } else {
      blocks.push([item]);
    }
    blockIndexByItemIndex[index] = blocks.length - 1;
    if (item.isGroupEnd) groupBlock = null;
  });

  return { blocks, blockIndexByItemIndex };
}
