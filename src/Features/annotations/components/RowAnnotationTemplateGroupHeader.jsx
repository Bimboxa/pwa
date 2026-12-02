import { useState } from "react";
import { useDispatch } from "react-redux";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { setAnnotationTemplatesHidden } from "Features/scopeVisibility/scopeVisibilitySlice";

import {
  Box,
  Typography,
  IconButton,
  InputBase,
  Tooltip,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import MoreHoriz from "@mui/icons-material/MoreHoriz";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import EditOutlined from "@mui/icons-material/EditOutlined";
import DeleteOutline from "@mui/icons-material/DeleteOutline";

import DialogDeleteAnnotationTemplateGroup from "./DialogDeleteAnnotationTemplateGroup";

import useAnnotationTemplateGroupActions from "../hooks/useAnnotationTemplateGroupActions";

// ---------------------------------------------------------------------------
// RowAnnotationTemplateGroupHeader — sortable header of a template group
// (item of buildAnnotationTemplateGroupItems):
// - drag handle (hover): moves the whole group;
// - eye: hides / reveals every template of the group (per-scope local state);
// - "..." menu when `canManage`: rename (inline, also on double click) and
//   delete (dialog).
// ---------------------------------------------------------------------------

// Same buttons as the template rows: 16px icon in a 24px IconButton.
const ACTION_BUTTON_SX = { p: 0.5, color: "panel.iconMuted" };
const ACTION_ICON_SX = { fontSize: 16 };

export default function RowAnnotationTemplateGroupHeader({
  item,
  listingId,
  // padding-left of the label, aligned on the template rows of the host list
  pl = 3,
  // height of a (single-line) template row of the host list
  rowHeight = 32,
  canDrag = true,
  canManage = true,
}) {
  const dispatch = useDispatch();

  // strings

  const renameS = "Renommer";
  const deleteS = "Supprimer";
  const showS = "Afficher les gabarits du groupe";
  const hideS = "Masquer les gabarits du groupe";

  // data

  const { renameGroup, deleteGroup } = useAnnotationTemplateGroupActions();

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  // state

  const [isHovered, setIsHovered] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [tempLabel, setTempLabel] = useState("");
  const [openDelete, setOpenDelete] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState(null);
  // "Renommer" picked in the menu: the edition starts once the menu is gone.
  const [pendingEdit, setPendingEdit] = useState(false);

  // helpers

  const templates = item.templates ?? [];
  const hasTemplates = templates.length > 0;
  const isHidden = hasTemplates && templates.every((t) => t.hidden);
  // The row stays "hovered" while its menu is open (the pointer is on it).
  const showActions =
    (isHovered || Boolean(menuAnchor)) && !isEditing && !isDragging;

  // handlers

  function handleOpenMenu(e) {
    e.stopPropagation();
    setMenuAnchor(e.currentTarget);
  }

  function handleCloseMenu() {
    setMenuAnchor(null);
    setIsHovered(false);
  }

  // The menu is a modal with a focus trap: an input focused while it is
  // still closing loses the focus at once (and the blur ends the edition).
  // So the edition only starts when the menu has exited.
  function handleRenameFromMenu(e) {
    e.stopPropagation();
    setPendingEdit(true);
    handleCloseMenu();
  }

  function handleMenuExited() {
    if (!pendingEdit) return;
    setPendingEdit(false);
    handleStartEdit();
  }

  function handleStartEdit(e) {
    e?.stopPropagation();
    if (!canManage) return;
    setTempLabel(item.groupLabel);
    setIsEditing(true);
  }

  async function handleCommitEdit() {
    setIsEditing(false);
    const label = tempLabel.trim();
    if (!label || label === item.groupLabel) return;
    await renameGroup(listingId, item.groupKey, label);
  }

  function handleKeyDown(e) {
    // Keep the keys out of the map editor shortcuts and of dnd-kit.
    e.stopPropagation();
    if (e.key === "Enter") handleCommitEdit();
    else if (e.key === "Escape") setIsEditing(false);
  }

  function handleToggleHidden(e) {
    e.stopPropagation();
    dispatch(
      setAnnotationTemplatesHidden({
        ids: templates.map((t) => t.id),
        hidden: !isHidden,
      })
    );
  }

  function handleDelete(e) {
    e.stopPropagation();
    handleCloseMenu();
    // An empty group has nothing to lose: no dialog.
    if (!hasTemplates) deleteGroup(listingId, item.groupKey);
    else setOpenDelete(true);
  }

  // render

  return (
    <Box
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }}
      {...attributes}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      sx={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        minHeight: rowHeight,
        pl,
        pr: 1,
        outline: "none",
      }}
    >
      {/* Drag handle: moves the whole group */}
      {canDrag && (
        <Box
          {...listeners}
          sx={{
            position: "absolute",
            left: 4,
            display: "flex",
            alignItems: "center",
            cursor: "grab",
            opacity: showActions ? 1 : 0,
            transition: "opacity 0.15s",
          }}
        >
          <DragIndicatorIcon sx={{ fontSize: 16, color: "panel.textLight" }} />
        </Box>
      )}

      {isEditing ? (
        <InputBase
          value={tempLabel}
          onChange={(e) => setTempLabel(e.target.value)}
          onBlur={handleCommitEdit}
          onKeyDown={handleKeyDown}
          autoFocus
          onFocus={(e) => e.target.select()}
          sx={{
            flex: 1,
            minWidth: 0,
            fontSize: "0.75rem",
            fontWeight: 600,
            px: 0.5,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 0.5,
            bgcolor: "background.paper",
            "& input": { p: 0, height: 20 },
          }}
        />
      ) : (
        <Typography
          variant="caption"
          noWrap
          onDoubleClick={handleStartEdit}
          sx={{
            flex: 1,
            minWidth: 0,
            color: isHidden ? "text.disabled" : "text.secondary",
            textTransform: "uppercase",
            fontWeight: 600,
            fontSize: "0.7rem",
            letterSpacing: 0.5,
          }}
        >
          {item.groupLabel}
        </Typography>
      )}

      {/* Actions (hover) — the eye stays visible while the group is hidden */}
      {!isEditing && (
        <Box sx={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
          {canManage && showActions && (
            <IconButton
              size="small"
              onClick={handleOpenMenu}
              sx={ACTION_BUTTON_SX}
            >
              <MoreHoriz sx={ACTION_ICON_SX} />
            </IconButton>
          )}
          {hasTemplates && (showActions || isHidden) && (
            <Tooltip title={isHidden ? showS : hideS}>
              <IconButton
                size="small"
                onClick={handleToggleHidden}
                sx={{
                  ...ACTION_BUTTON_SX,
                  color: isHidden ? "secondary.main" : "panel.iconMuted",
                }}
              >
                {isHidden ? (
                  <VisibilityOff sx={ACTION_ICON_SX} />
                ) : (
                  <Visibility sx={ACTION_ICON_SX} />
                )}
              </IconButton>
            </Tooltip>
          )}
        </Box>
      )}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={handleCloseMenu}
        onClick={(e) => e.stopPropagation()}
        // "Renommer" focuses the inline input: the menu must not take the
        // focus back.
        disableRestoreFocus
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          list: { dense: true },
          transition: { onExited: handleMenuExited },
        }}
      >
        <MenuItem onClick={handleRenameFromMenu}>
          <ListItemIcon>
            <EditOutlined fontSize="small" />
          </ListItemIcon>
          <ListItemText>{renameS}</ListItemText>
        </MenuItem>
        <MenuItem onClick={handleDelete}>
          <ListItemIcon>
            <DeleteOutline fontSize="small" />
          </ListItemIcon>
          <ListItemText>{deleteS}</ListItemText>
        </MenuItem>
      </Menu>

      {openDelete && (
        <DialogDeleteAnnotationTemplateGroup
          open={openDelete}
          onClose={() => setOpenDelete(false)}
          listingId={listingId}
          groupKey={item.groupKey}
          groupLabel={item.groupLabel}
          templates={templates}
        />
      )}
    </Box>
  );
}
