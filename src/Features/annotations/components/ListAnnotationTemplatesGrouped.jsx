import { useState, useMemo, useCallback } from "react";

import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

import { List } from "@mui/material";

import RowAnnotationTemplateGroupHeader from "./RowAnnotationTemplateGroupHeader";
import RowAnnotationTemplateGroupEnd from "./RowAnnotationTemplateGroupEnd";

import useAnnotationTemplateGroups from "../hooks/useAnnotationTemplateGroups";
import useReorderAnnotationTemplates from "../hooks/useReorderAnnotationTemplates";

import buildAnnotationTemplateGroupItems, {
  GROUP_HEADER_ID_PREFIX,
} from "../utils/buildAnnotationTemplateGroupItems";
import normalizeGroupLabel from "../utils/normalizeGroupLabel";

// ---------------------------------------------------------------------------
// ListAnnotationTemplatesGrouped — sortable template list of ONE listing,
// with its groups (PopperMapListings, Dessin left panel).
//
// Drag & drop:
// - a group header moves the whole group;
// - a template moves alone, in / out of the groups (between a header and its
//   end bound = in the group).
// Group headers: rename, delete, eye (see RowAnnotationTemplateGroupHeader).
//
//   templates     displayed templates, sorted (may be a filtered view)
//   allTemplates  every template of the listing, sorted — the reorder is
//                 resolved against it (defaults to `templates`)
//   renderTemplate(template, { dimmed })  sortable template row (the host
//                 owns its row component); `dimmed`: its group is dragged
// ---------------------------------------------------------------------------

export default function ListAnnotationTemplatesGrouped({
  listingId,
  templates,
  allTemplates,
  renderTemplate,
  // no drag at all (listing linked from another scope)
  readOnly = false,
  // rename / delete groups, show the empty ones
  canManageGroups = true,
  // horizontal insets, aligned on the host rows
  headerPl = 3,
  dividerMx = 3,
  // height of a single-line template row of the host (group headers match it)
  rowHeight = 32,
}) {
  // data

  const groups = useAnnotationTemplateGroups(listingId);
  const reorderAnnotationTemplates = useReorderAnnotationTemplates();

  // state

  const [activeId, setActiveId] = useState(null);

  // helpers

  const items = useMemo(
    () =>
      buildAnnotationTemplateGroupItems(templates, groups, {
        includeEmptyGroups: canManageGroups,
      }),
    [templates, groups, canManageGroups]
  );

  const sortableIds = useMemo(() => items.map((item) => item.id), [items]);

  const isGroupDragged =
    typeof activeId === "string" && activeId.startsWith(GROUP_HEADER_ID_PREFIX);
  const draggedGroupKey = isGroupDragged
    ? activeId.slice(GROUP_HEADER_ID_PREFIX.length)
    : null;
  const isTemplateDragged = Boolean(activeId) && !isGroupDragged;

  // dnd

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const handleDragStart = useCallback((event) => {
    setActiveId(event.active?.id ?? null);
  }, []);

  const handleDragEnd = useCallback(
    (event) => {
      setActiveId(null);
      if (readOnly) return;
      reorderAnnotationTemplates(event, allTemplates ?? templates, listingId);
    },
    [reorderAnnotationTemplates, allTemplates, templates, listingId, readOnly]
  );

  const handleDragCancel = useCallback(() => setActiveId(null), []);

  // render

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext
        items={sortableIds}
        strategy={verticalListSortingStrategy}
      >
        <List dense disablePadding>
          {items.map((item) => {
            if (item.isGroupHeader) {
              return (
                <RowAnnotationTemplateGroupHeader
                  key={item.id}
                  item={item}
                  listingId={listingId}
                  pl={headerPl}
                  rowHeight={rowHeight}
                  canDrag={!readOnly}
                  canManage={canManageGroups}
                />
              );
            }
            if (item.isGroupEnd) {
              return (
                <RowAnnotationTemplateGroupEnd
                  key={item.id}
                  item={item}
                  pl={headerPl}
                  mx={dividerMx}
                  highlight={isTemplateDragged}
                />
              );
            }
            return renderTemplate(item, {
              dimmed:
                Boolean(draggedGroupKey) &&
                normalizeGroupLabel(item.groupLabel) === draggedGroupKey,
            });
          })}
        </List>
      </SortableContext>
    </DndContext>
  );
}
