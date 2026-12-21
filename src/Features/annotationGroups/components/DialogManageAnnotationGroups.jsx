import { useEffect, useState } from "react";

import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputBase,
  List,
  ListItem,
  Tooltip,
  Typography,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import DragIndicator from "@mui/icons-material/DragIndicator";

import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import useAnnotationGroups from "../hooks/useAnnotationGroups";
import useCreateAnnotationGroup from "../hooks/useCreateAnnotationGroup";
import useUpdateAnnotationGroup from "../hooks/useUpdateAnnotationGroup";
import useDeleteAnnotationGroup from "../hooks/useDeleteAnnotationGroup";
import useReorderAnnotationGroups from "../hooks/useReorderAnnotationGroups";

// the editors' hotkeys must not fire while typing in the dialog
const stopKeys = (e) => e.stopPropagation();

// One row of the groups list: drag handle, name edited in place (saved on
// blur / Enter, Escape restores it), delete in two clicks.
function SortableRowAnnotationGroup({ group, readOnly, onRename, onDelete }) {
  // strings

  const deleteS = "Supprimer le groupe";
  const confirmS = "Supprimer";

  // state

  const [name, setName] = useState(group.name ?? "");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setName(group.name ?? "");
  }, [group.name]);

  // dnd

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: group.id, disabled: readOnly });

  // handlers

  function handleCommit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(group.name ?? "");
      return;
    }
    if (trimmed !== group.name) onRename(group.id, trimmed);
  }

  function handleKeyDown(e) {
    e.stopPropagation();
    if (e.key === "Enter") e.target.blur();
    if (e.key === "Escape") {
      setName(group.name ?? "");
      // blur after the state reset, so the commit sees the stored name
      const input = e.target;
      setTimeout(() => input.blur(), 0);
    }
  }

  // render

  return (
    <ListItem
      ref={setNodeRef}
      disableGutters
      disablePadding
      divider
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 1 : "auto",
        opacity: isDragging ? 0.8 : 1,
      }}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 0.5,
        py: 0.25,
        bgcolor: "background.paper",
        "&:last-of-type": { borderBottom: 0 },
      }}
    >
      {!readOnly && (
        <Box
          component="span"
          {...attributes}
          {...listeners}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            flexShrink: 0,
            color: "text.disabled",
            cursor: "grab",
            touchAction: "none",
            "&:active": { cursor: "grabbing" },
          }}
        >
          <DragIndicator sx={{ fontSize: 18 }} />
        </Box>
      )}
      <InputBase
        value={name}
        readOnly={readOnly}
        onChange={(e) => setName(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={handleKeyDown}
        onKeyUp={stopKeys}
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: (theme) => theme.typography.body2.fontSize,
        }}
      />
      {!readOnly &&
        (confirming ? (
          <Button
            size="small"
            color="error"
            onClick={() => onDelete(group.id)}
            onBlur={() => setConfirming(false)}
            autoFocus
          >
            {confirmS}
          </Button>
        ) : (
          <Tooltip title={deleteS} placement="left">
            <IconButton size="small" onClick={() => setConfirming(true)}>
              <DeleteOutline sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        ))}
    </ListItem>
  );
}

// « Gérer les groupes »: the annotation groups of the scope — drag to
// reorder (fractional orderIndex), rename in place, delete, add at the end.
// Deleting a group keeps its annotations: they simply leave the group.
export default function DialogManageAnnotationGroups({
  open,
  onClose,
  readOnly = false,
}) {
  // strings

  const titleS = "Groupes d'annotations";
  const emptyS = "Aucun groupe pour l'instant.";
  const helperS =
    "Glissez les groupes pour les ordonner. Supprimer un groupe ne supprime pas ses annotations.";
  const newS = "Nouveau groupe";
  const addS = "Ajouter";
  const closeS = "Fermer";

  // data

  const groups = useAnnotationGroups({ enabled: open });
  const createAnnotationGroup = useCreateAnnotationGroup();
  const updateAnnotationGroup = useUpdateAnnotationGroup();
  const deleteAnnotationGroup = useDeleteAnnotationGroup();
  const reorderAnnotationGroups = useReorderAnnotationGroups();

  // state

  const [newName, setNewName] = useState("");
  // order shown between the drop and the db refresh (no snap back)
  const [droppedGroups, setDroppedGroups] = useState(null);

  useEffect(() => {
    setDroppedGroups(null);
  }, [groups]);

  // dnd

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // helpers

  const displayedGroups = droppedGroups ?? groups;
  const ids = displayedGroups.map((g) => g.id);

  // handlers

  function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(active.id);
    const to = ids.indexOf(over.id);
    if (from === -1 || to === -1) return;
    const ordered = arrayMove(displayedGroups, from, to);
    setDroppedGroups(ordered);
    reorderAnnotationGroups(ordered, active.id);
  }

  async function handleAdd() {
    if (!newName.trim()) return;
    await createAnnotationGroup({ name: newName });
    setNewName("");
  }

  // render

  if (!open) return null;

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{titleS}</DialogTitle>
      <DialogContent>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", mb: 1 }}
        >
          {displayedGroups.length === 0 ? emptyS : helperS}
        </Typography>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <List disablePadding>
              {displayedGroups.map((group) => (
                <SortableRowAnnotationGroup
                  key={group.id}
                  group={group}
                  readOnly={readOnly}
                  onRename={(id, name) => updateAnnotationGroup(id, { name })}
                  onDelete={deleteAnnotationGroup}
                />
              ))}
            </List>
          </SortableContext>
        </DndContext>
        {!readOnly && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
            <InputBase
              value={newName}
              placeholder={newS}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") handleAdd();
              }}
              onKeyUp={stopKeys}
              sx={{
                flex: 1,
                px: 1,
                py: 0.25,
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1,
                fontSize: (theme) => theme.typography.body2.fontSize,
              }}
            />
            <Button
              size="small"
              startIcon={<Add />}
              disabled={!newName.trim()}
              onClick={handleAdd}
            >
              {addS}
            </Button>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{closeS}</Button>
      </DialogActions>
    </Dialog>
  );
}
