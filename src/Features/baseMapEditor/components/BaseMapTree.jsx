import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { useDispatch, useSelector } from "react-redux";

import {
  setDisplayedBaseMapListingId,
  toggleListingCollapsed,
} from "../baseMapEditorSlice";
import { setSelectedBaseMapsListingId } from "Features/mapEditor/mapEditorSlice";
import { setSelectedItem } from "Features/selection/selectionSlice";

import { Avatar, Box, List, Paper, Typography } from "@mui/material";
import { Folder } from "@mui/icons-material";

import {
  DndContext,
  DragOverlay,
  closestCenter,
  pointerWithin,
  rectIntersection,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { generateKeyBetween } from "fractional-indexing";

import useProjectBaseMapListings from "Features/baseMaps/hooks/useProjectBaseMapListings";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useUpdateEntity from "Features/entities/hooks/useUpdateEntity";
import useMoveBaseMapToListing from "Features/baseMaps/hooks/useMoveBaseMapToListing";

import db, { withSystemWrite } from "App/db/db";
import ensureBaseMapSortIndexes from "Features/baseMaps/utils/ensureBaseMapSortIndexes";
import reorderBaseMapInListingUtil from "Features/baseMaps/utils/reorderBaseMapInListing";

import { canMergeBaseMaps } from "Features/baseMaps/services/mergeBaseMapAsVersionsService";
import {
  DROP_POSITIONS,
  getDropPosition,
  getInsertBeforeId,
  getReorderHoverId,
} from "Features/baseMaps/utils/baseMapDropPosition";

import BaseMapTreeItem from "./BaseMapTreeItem";
import DialogExtractBaseMapVersion from "./DialogExtractBaseMapVersion";
import DialogMergeBaseMapAsVersion from "./DialogMergeBaseMapAsVersion";

// Collision detection: group drags only snap to other group headers;
// baseMap and version drags use pointer position (accurate over rows and
// headers).
function treeCollisionDetection(args) {
  const type = args.active?.data?.current?.type;
  if (type === "group") {
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (c) => c.data?.current?.type === "group"
      ),
    });
  }
  const within = pointerWithin(args);
  if (within.length > 0) return within;
  return rectIntersection(args);
}

export default function BaseMapTree() {
  const dispatch = useDispatch();

  // data

  const displayedListingId = useSelector(
    (s) => s.baseMapEditor.displayedBaseMapListingId
  );
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const collapsedListingIds = useSelector(
    (s) => s.baseMapEditor.collapsedListingIds
  );
  const listings = useProjectBaseMapListings();
  const { value: allBaseMaps } = useBaseMaps();
  const updateEntity = useUpdateEntity();
  const moveBaseMapToListing = useMoveBaseMapToListing();

  // state

  const [activeDrag, setActiveDrag] = useState(null); // {type, item, sourceListingId}
  const [overListingId, setOverListingId] = useState(null);
  // the hovered base map row + where in it (BEFORE / INSIDE / AFTER)
  const [dropTarget, setDropTarget] = useState(null);
  // pending confirmations: a base map dropped ON another one (it becomes a
  // version), a version dragged OUT of its base map (it becomes a base map)
  const [mergeRequest, setMergeRequest] = useState(null);
  const [extractRequest, setExtractRequest] = useState(null);

  // helpers

  const baseMapsByListingId = useMemo(() => {
    const byId = new Set((allBaseMaps || []).map((bm) => bm.id));
    const byListing = {};
    (allBaseMaps || []).forEach((bm) => {
      // A photo replaced by its "mise à plat" counterpart is hidden from the
      // lists (the props toggle "Photo d'origine / Mise à plat" reaches it).
      if (
        bm.isPhoto &&
        bm.flattenedBaseMapId &&
        byId.has(bm.flattenedBaseMapId)
      )
        return;
      if (!byListing[bm.listingId]) byListing[bm.listingId] = [];
      byListing[bm.listingId].push(bm);
    });
    return byListing;
  }, [allBaseMaps]);

  const listingIds = useMemo(
    () => (listings || []).map((l) => l.id),
    [listings]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // effects - auto-select first listing

  useEffect(() => {
    if (displayedListingId) return;
    if (!listings?.length) return;
    const first = listings[0];
    dispatch(setDisplayedBaseMapListingId(first.id));
  }, [displayedListingId, listings, dispatch]);

  // handlers - dnd

  function handleDragStart({ active }) {
    const type = active.data.current?.type;
    if (type === "group") {
      const item = listings?.find((l) => l.id === active.id);
      setActiveDrag(item ? { type, item } : null);
    } else if (type === "baseMap") {
      const sourceListingId = active.data.current?.listingId;
      const item = baseMapsByListingId[sourceListingId]?.find(
        (bm) => bm.id === active.id
      );
      setActiveDrag(item ? { type, item, sourceListingId } : null);
    } else if (type === "version") {
      const baseMap = findBaseMap(active.data.current?.baseMapId);
      const item = baseMap?.versions?.find((v) => v.id === active.id);
      setActiveDrag(item ? { type, item } : null);
    }
  }

  function findBaseMap(id) {
    return (allBaseMaps || []).find((bm) => bm.id === id) ?? null;
  }

  // Where the dragged item would land on the hovered base map row:
  // - a base map: BEFORE / AFTER (reorder, move to the folder) or INSIDE (it
  //   becomes a version of that base map — only where that is possible); the
  //   version rows of a base map stand for that base map;
  // - a version: BEFORE / AFTER (it becomes a base map there). On its own
  //   base map, only BEFORE counts: the lower half is where its sibling
  //   versions start.
  function getRowDropTarget(event) {
    const { active, over } = event;
    if (!over || over.id === active.id) return null;
    const type = active.data.current?.type;
    const overData = over.data.current;
    if (type === "baseMap") {
      const source = findBaseMap(active.id);
      if (overData?.type === "version") {
        const target = findBaseMap(overData.baseMapId);
        if (!source || !target || target.id === source.id) return null;
        return canMergeBaseMaps(source, target)
          ? { id: target.id, position: DROP_POSITIONS.INSIDE }
          : null;
      }
      if (overData?.type !== "baseMap") return null;
      const target = findBaseMap(over.id);
      if (!source || !target) return null;
      return {
        id: over.id,
        position: getDropPosition(event, {
          allowInside: canMergeBaseMaps(source, target),
        }),
      };
    }
    if (type === "version") {
      if (overData?.type !== "baseMap") return null;
      const position = getDropPosition(event, { allowInside: false });
      if (
        over.id === active.data.current?.baseMapId &&
        position !== DROP_POSITIONS.BEFORE
      ) {
        return null;
      }
      return { id: over.id, position };
    }
    return null;
  }

  function handleDragOver(event) {
    const { active, over } = event;
    const type = active.data.current?.type;
    if (type !== "baseMap" && type !== "version") {
      setOverListingId(null);
      setDropTarget(null);
      return;
    }
    const overData = over?.data?.current;
    let targetListingId = null;
    if (overData?.type === "baseMap") targetListingId = overData.listingId;
    else if (overData?.type === "group") targetListingId = over.id;
    // A version leaves its base map: its own folder is a target too.
    const isForeignOrVersion =
      type === "version"
        ? overData?.type === "group"
        : targetListingId !== active.data.current?.listingId;
    setOverListingId(isForeignOrVersion ? targetListingId : null);
    const next = getRowDropTarget(event);
    setDropTarget((prev) =>
      prev?.id === next?.id && prev?.position === next?.position ? prev : next
    );
  }

  function handleDragCancel() {
    setActiveDrag(null);
    setOverListingId(null);
    setDropTarget(null);
  }

  async function handleDragEnd(event) {
    const { active, over } = event;
    const type = active.data.current?.type;
    setActiveDrag(null);
    setOverListingId(null);
    setDropTarget(null);
    if (!over) return;
    const rowDrop = getRowDropTarget(event);

    try {
      if (type === "group") await handleGroupDragEnd(active, over);
      else if (type === "baseMap") {
        if (rowDrop) await handleBaseMapRowDrop(active, rowDrop);
        else await handleBaseMapDragEnd(active, over);
      } else if (type === "version") {
        await handleVersionDragEnd(active, over, rowDrop);
      }
    } catch (e) {
      console.error("[BaseMapTree] DnD error:", e);
    }
  }

  async function handleGroupDragEnd(active, over) {
    if (!listings?.length || active.id === over.id) return;
    const oldIndex = listingIds.indexOf(active.id);
    const newIndex = listingIds.indexOf(over.id);
    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

    // Full re-rank in the new display order: robust against legacy
    // listings with no rank (or alphabetical-only ordering).
    const reordered = arrayMove([...listings], oldIndex, newIndex);
    let prev = null;
    const updates = [];
    for (const l of reordered) {
      const rank = generateKeyBetween(prev, null);
      if (l.rank !== rank) updates.push({ id: l.id, rank });
      prev = rank;
    }
    // Group order is shared display metadata, not owned content: write it
    // as a system write so non-owners can reorder groups too.
    await withSystemWrite(() =>
      db.transaction("rw", db.listings, async () => {
        for (const u of updates) {
          await db.listings.update(u.id, { rank: u.rank });
        }
      })
    );
  }

  async function handleBaseMapDragEnd(active, over) {
    if (active.id === over.id) return;

    const sourceListingId = active.data.current?.listingId;
    const overData = over.data?.current;

    let targetListingId = null;
    let overBaseMapId = null;
    if (overData?.type === "baseMap") {
      targetListingId = overData.listingId;
      overBaseMapId = over.id;
    } else if (overData?.type === "group") {
      targetListingId = over.id;
    } else {
      return;
    }

    const baseMap = baseMapsByListingId[sourceListingId]?.find(
      (bm) => bm.id === active.id
    );
    const targetListing = listings?.find((l) => l.id === targetListingId);
    if (!baseMap || !targetListing) return;

    if (targetListingId === sourceListingId) {
      if (!overBaseMapId) return; // dropped on its own group header
      await reorderBaseMapInListing(baseMap, overBaseMapId, targetListing);
    } else {
      await moveBaseMapAcrossListings(
        baseMap,
        sourceListingId,
        targetListing,
        overBaseMapId
      );
    }
  }

  // A base map dropped on a base map row. INSIDE: it becomes a version of
  // that base map (confirmed in a dialog). BEFORE / AFTER: reorder, or move
  // to the folder of that row.
  async function handleBaseMapRowDrop(active, rowDrop) {
    const baseMap = findBaseMap(active.id);
    const overBaseMap = findBaseMap(rowDrop.id);
    if (!baseMap || !overBaseMap) return;
    if (rowDrop.position === DROP_POSITIONS.INSIDE) {
      setMergeRequest({
        sourceBaseMapId: baseMap.id,
        targetBaseMapId: overBaseMap.id,
      });
      return;
    }
    const sourceListingId = active.data.current?.listingId;
    const targetListing = listings?.find((l) => l.id === overBaseMap.listingId);
    if (!targetListing) return;
    const ids = (baseMapsByListingId[targetListing.id] || []).map(
      (bm) => bm.id
    );
    const beforeId = getInsertBeforeId({
      ids,
      draggedId: baseMap.id,
      overId: overBaseMap.id,
      position: rowDrop.position,
    });
    if (targetListing.id === sourceListingId) {
      const hoverId = getReorderHoverId({
        ids,
        draggedId: baseMap.id,
        beforeId,
      });
      if (hoverId) {
        await reorderBaseMapInListing(baseMap, hoverId, targetListing);
      }
      return;
    }
    await moveBaseMapAcrossListings(
      baseMap,
      sourceListingId,
      targetListing,
      beforeId
    );
  }

  // A version dropped on a sibling: reorder inside its base map. Dropped on
  // a folder header or next to a base map row: it leaves its base map and
  // becomes a base map there (confirmed in a dialog).
  async function handleVersionDragEnd(active, over, rowDrop) {
    const baseMapId = active.data.current?.baseMapId;
    const overData = over.data?.current;

    if (overData?.type === "version") {
      if (overData.baseMapId !== baseMapId || over.id === active.id) return;
      await reorderVersions(baseMapId, active.id, over.id);
      return;
    }

    let targetListingId = null;
    let beforeId = null;
    if (overData?.type === "group") {
      targetListingId = over.id;
    } else if (rowDrop) {
      const overBaseMap = findBaseMap(rowDrop.id);
      if (!overBaseMap) return;
      targetListingId = overBaseMap.listingId;
      beforeId = getInsertBeforeId({
        ids: (baseMapsByListingId[targetListingId] || []).map((bm) => bm.id),
        draggedId: null,
        overId: overBaseMap.id,
        position: rowDrop.position,
      });
    } else {
      return;
    }
    const targetListing = listings?.find((l) => l.id === targetListingId);
    if (!targetListing) return;

    const targetGroup = baseMapsByListingId[targetListing.id] || [];
    const sortIndices = await ensureBaseMapSortIndexes(
      targetGroup,
      targetListing,
      updateEntity
    );
    const index = beforeId
      ? targetGroup.findIndex((bm) => bm.id === beforeId)
      : targetGroup.length;
    const sortIndex = generateKeyBetween(
      index > 0 ? sortIndices[index - 1] : null,
      sortIndices[index] ?? null
    );
    setExtractRequest({
      baseMapId,
      versionId: active.id,
      listingId: targetListing.id,
      sortIndex,
    });
  }

  async function reorderVersions(baseMapId, activeId, overId) {
    const baseMap = findBaseMap(baseMapId);
    const sortedVersions = [...(baseMap?.versions || [])].sort((a, b) =>
      (a.fractionalIndex || "").localeCompare(b.fractionalIndex || "")
    );
    const oldIdx = sortedVersions.findIndex((v) => v.id === activeId);
    const newIdx = sortedVersions.findIndex((v) => v.id === overId);
    if (oldIdx === -1 || newIdx === -1) return;
    const reordered = arrayMove(sortedVersions, oldIdx, newIdx);
    let prev = null;
    const updates = [];
    for (const v of reordered) {
      const fractionalIndex = generateKeyBetween(prev, null);
      if (v.fractionalIndex !== fractionalIndex) {
        updates.push({ key: v.id, changes: { fractionalIndex } });
      }
      prev = fractionalIndex;
    }
    if (updates.length > 0) await db.baseMapVersions.bulkUpdate(updates);
  }

  function handleExtractDone() {
    const listingId = extractRequest?.listingId;
    if (listingId && collapsedListingIds.includes(listingId)) {
      dispatch(toggleListingCollapsed(listingId));
    }
  }

  async function reorderBaseMapInListing(baseMap, overBaseMapId, listing) {
    await reorderBaseMapInListingUtil({
      baseMap,
      overBaseMapId,
      group: baseMapsByListingId[listing.id] || [],
      listing,
      updateEntity,
    });
  }

  async function moveBaseMapAcrossListings(
    baseMap,
    sourceListingId,
    targetListing,
    overBaseMapId
  ) {
    const targetGroup = baseMapsByListingId[targetListing.id] || [];
    const sortIndices = await ensureBaseMapSortIndexes(
      targetGroup,
      targetListing,
      updateEntity
    );

    let newSortIndex;
    if (overBaseMapId) {
      // Insert before the hovered row
      const overIdx = targetGroup.findIndex((bm) => bm.id === overBaseMapId);
      newSortIndex = generateKeyBetween(
        overIdx > 0 ? sortIndices[overIdx - 1] : null,
        sortIndices[overIdx] ?? null
      );
    } else {
      // Dropped on the group header: append at the end
      newSortIndex = generateKeyBetween(
        sortIndices.length > 0 ? sortIndices[sortIndices.length - 1] : null,
        null
      );
    }

    await moveBaseMapToListing({
      baseMapId: baseMap.id,
      sourceListingId,
      targetListingId: targetListing.id,
      newSortIndex,
    });

    // post-move UX
    if (collapsedListingIds.includes(targetListing.id)) {
      dispatch(toggleListingCollapsed(targetListing.id));
    }
    if (selectedBaseMapId === baseMap.id) {
      dispatch(setDisplayedBaseMapListingId(targetListing.id));
      dispatch(setSelectedBaseMapsListingId(targetListing.id));
      dispatch(
        setSelectedItem({
          id: baseMap.id,
          type: "BASE_MAP",
          listingId: targetListing.id,
        })
      );
    }
  }

  // render

  return (
    // No horizontal padding: the groups' white blocks span the full panel
    // width (edge to edge).
    <Box sx={{ py: 1 }}>
      <DndContext
        id="basemap-tree-dnd"
        sensors={sensors}
        collisionDetection={treeCollisionDetection}
        onDragStart={handleDragStart}
        onDragMove={handleDragOver}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <SortableContext
          items={listingIds}
          strategy={verticalListSortingStrategy}
        >
          <List dense disablePadding>
            {listings?.map((listing) => (
              <BaseMapTreeItem
                key={listing.id}
                listing={listing}
                baseMaps={baseMapsByListingId[listing.id] || []}
                isDropTarget={overListingId === listing.id}
                dropTarget={dropTarget}
              />
            ))}
          </List>
        </SortableContext>

        {/* Portal to body: an ancestor with a CSS transform would offset
            the overlay's fixed positioning away from the pointer. */}
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {activeDrag?.type === "group" && (
              <Paper
                elevation={4}
                sx={{ display: "flex", alignItems: "center", gap: 1, p: 1 }}
              >
                <Folder fontSize="small" color="action" />
                <Typography variant="body2">{activeDrag.item.name}</Typography>
              </Paper>
            )}
            {activeDrag?.type === "baseMap" && (
              <Paper
                elevation={4}
                sx={{ display: "flex", alignItems: "center", gap: 1, p: 1 }}
              >
                <Avatar
                  src={
                    activeDrag.item?.getThumbnail?.() ||
                    activeDrag.item?.image?.thumbnail
                  }
                  variant="rounded"
                  sx={{ width: 28, height: 28 }}
                />
                <Typography variant="body2">{activeDrag.item.name}</Typography>
              </Paper>
            )}
            {activeDrag?.type === "version" && (
              <Paper
                elevation={4}
                sx={{ display: "flex", alignItems: "center", gap: 1, p: 1 }}
              >
                <Avatar
                  src={activeDrag.item?.image?.thumbnail}
                  variant="rounded"
                  sx={{ width: 20, height: 20 }}
                />
                <Typography variant="caption">
                  {activeDrag.item.label}
                </Typography>
              </Paper>
            )}
          </DragOverlay>,
          document.body
        )}
      </DndContext>

      {mergeRequest && (
        <DialogMergeBaseMapAsVersion
          open
          sourceBaseMapId={mergeRequest.sourceBaseMapId}
          targetBaseMapId={mergeRequest.targetBaseMapId}
          onClose={() => setMergeRequest(null)}
        />
      )}
      {extractRequest && (
        <DialogExtractBaseMapVersion
          open
          baseMapId={extractRequest.baseMapId}
          versionId={extractRequest.versionId}
          listingId={extractRequest.listingId}
          sortIndex={extractRequest.sortIndex}
          onClose={() => setExtractRequest(null)}
          onDone={handleExtractDone}
        />
      )}
    </Box>
  );
}
