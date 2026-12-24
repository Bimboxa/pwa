import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setOpenedCommentId } from "../commentsSlice";

import { Box, List, ListItemButton, Tooltip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DragIndicator from "@mui/icons-material/DragIndicator";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";

import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import db from "App/db/db";

import openCommentService from "../services/openCommentService";
import reorderCommentService from "../services/reorderCommentService";

// Infos of a listing as rows, in reading order: drag handle (`canEdit` —
// dropping a row rewrites its sort index, hence the numbers), number pill,
// title, located mark and, on hover, the delete button. Clicking a row opens
// the info and restores its view context, exactly like its pill of the infos
// bar does.

// -- Sortable row --

function SortableRowComment({ comment, num, opened, canEdit, onDelete }) {
  const dispatch = useDispatch();

  // strings

  const untitledS = "Sans titre";
  const locatedS = "Localisée";
  const dragS = "Glisser pour réordonner";
  const deleteS = "Supprimer";

  // data

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: comment.id, disabled: !canEdit });

  // render

  return (
    <ListItemButton
      ref={setNodeRef}
      onClick={() => openCommentService({ comment, dispatch })}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 1200 : "auto",
        opacity: isDragging ? 0.8 : 1,
      }}
      sx={{
        gap: 1,
        pl: canEdit ? 0.5 : 1.5,
        pr: 1,
        py: 0.5,
        minHeight: 36,
        bgcolor: (theme) =>
          opened ? alpha(theme.palette.secondary.main, 0.08) : "transparent",
        "& .comment-actions": { visibility: "hidden" },
        "&:hover .comment-actions": { visibility: "visible" },
        "&:hover": {
          bgcolor: (theme) =>
            opened
              ? alpha(theme.palette.secondary.main, 0.12)
              : theme.palette.action.hover,
        },
      }}
    >
      {canEdit && (
        <Tooltip title={dragS} arrow placement="left">
          <Box
            component="span"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              flexShrink: 0,
              color: "panel.iconMuted",
              cursor: "grab",
              touchAction: "none",
              "&:active": { cursor: "grabbing" },
            }}
          >
            <DragIndicator sx={{ fontSize: 16 }} />
          </Box>
        </Tooltip>
      )}

      <Box
        sx={{
          width: 24,
          height: 24,
          flexShrink: 0,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          bgcolor: opened ? "secondary.main" : "common.black",
          color: "common.white",
        }}
      >
        {num}
      </Box>

      <Typography
        variant="body2"
        noWrap
        sx={{
          flex: 1,
          minWidth: 0,
          fontWeight: opened ? 600 : 400,
          color: comment.title ? "text.primary" : "text.disabled",
        }}
      >
        {comment.title || untitledS}
      </Typography>

      {comment.location && (
        <Tooltip title={locatedS} arrow>
          <PlaceOutlinedIcon sx={{ fontSize: 16, color: "text.secondary" }} />
        </Tooltip>
      )}

      {canEdit && (
        <Tooltip title={deleteS} arrow placement="top">
          <Box
            component="button"
            className="comment-actions"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(comment);
            }}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 24,
              height: 24,
              p: 0,
              border: "none",
              borderRadius: 1.5,
              flexShrink: 0,
              cursor: "pointer",
              color: "text.secondary",
              bgcolor: "action.hover",
              "&:hover": { bgcolor: "action.selected" },
            }}
          >
            <DeleteOutlineIcon sx={{ fontSize: 16 }} />
          </Box>
        </Tooltip>
      )}
    </ListItemButton>
  );
}

// -- List --

export default function ListSortableComments({ comments, canEdit = false }) {
  const dispatch = useDispatch();

  // strings

  const deleteConfirmS = "Supprimer cette info ?";

  // data

  const openedCommentId = useSelector((s) => s.comments.openedCommentId);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // state

  // order shown between the drop and the database echo (no jump back)
  const [pendingIds, setPendingIds] = useState(null);

  // helpers

  const displayedComments = useMemo(() => {
    if (!pendingIds) return comments;
    const byId = new Map(comments.map((c) => [c.id, c]));
    const ordered = pendingIds.map((id) => byId.get(id)).filter(Boolean);
    return ordered.length === comments.length ? ordered : comments;
  }, [comments, pendingIds]);
  const ids = useMemo(
    () => displayedComments.map((c) => c.id),
    [displayedComments]
  );

  // effects

  useEffect(() => {
    setPendingIds(null);
  }, [comments]);

  // handlers

  async function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    setPendingIds(arrayMove(ids, oldIndex, newIndex));
    try {
      await reorderCommentService({
        comments: displayedComments,
        activeId: active.id,
        overId: over.id,
      });
    } catch (error) {
      setPendingIds(null);
      console.error("[comments] reorder failed", error);
    }
  }

  async function handleDelete(comment) {
    if (!window.confirm(deleteConfirmS)) return;
    await db.comments.delete(comment.id);
    if (comment.id === openedCommentId) dispatch(setOpenedCommentId(null));
  }

  // render

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <List dense disablePadding>
          {displayedComments.map((comment, index) => (
            <SortableRowComment
              key={comment.id}
              comment={comment}
              num={index + 1}
              opened={comment.id === openedCommentId}
              canEdit={canEdit}
              onDelete={handleDelete}
            />
          ))}
        </List>
      </SortableContext>
    </DndContext>
  );
}
