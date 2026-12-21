import { useState } from "react";

import {
  Chip,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import Check from "@mui/icons-material/Check";

import IconAnnotationGroup from "Features/icons/IconAnnotationGroup";

import useAnnotationGroups from "../hooks/useAnnotationGroups";
import useSetAnnotationsGroup from "../hooks/useSetAnnotationsGroup";

import DialogCreateAnnotationGroup from "./DialogCreateAnnotationGroup";

import {
  NO_ANNOTATION_GROUP_KEY,
  getAnnotationGroupKey,
} from "../utils/annotationGroupKeys";

// Chip of the annotation edit toolbars: shows the group of the selected
// annotation(s) and moves them into another group of the scope (or out of
// any group, or into a group created on the spot).
export default function ChipAnnotationGroupSelector({ annotations }) {
  // strings

  const noGroupS = "Aucun groupe";
  const addToGroupS = "Groupe";
  const newGroupS = "Nouveau groupe…";
  const tooltipS = "Ajouter à un groupe";

  // data

  const groups = useAnnotationGroups();
  const setAnnotationsGroup = useSetAnnotationsGroup();

  // state

  const [anchorEl, setAnchorEl] = useState(null);
  const [openCreate, setOpenCreate] = useState(false);

  // helpers

  const annotationIds = annotations.map((a) => a.id);
  const groupIdSet = new Set(groups.map((g) => g.id));
  const uniqueKeys = [
    ...new Set(annotations.map((a) => getAnnotationGroupKey(a, groupIdSet))),
  ];
  const isMixed = uniqueKeys.length > 1;
  const currentGroup =
    !isMixed && uniqueKeys[0]
      ? groups.find((g) => g.id === uniqueKeys[0])
      : null;
  const chipLabel = isMixed
    ? `${uniqueKeys.length} groupes`
    : (currentGroup?.name ?? addToGroupS);

  // handlers

  function handleOpen(e) {
    e.stopPropagation();
    setAnchorEl(e.currentTarget);
  }

  async function handleSelect(groupId) {
    setAnchorEl(null);
    await setAnnotationsGroup(annotationIds, groupId);
  }

  function handleNewGroup() {
    setAnchorEl(null);
    setOpenCreate(true);
  }

  // render

  if (annotations.length === 0) return null;

  const renderItem = (key, label, groupId) => {
    const isSelected = uniqueKeys.includes(key);
    return (
      <MenuItem key={key || "none"} onClick={() => handleSelect(groupId)} dense>
        {isSelected && (
          <ListItemIcon>
            <Check fontSize="small" />
          </ListItemIcon>
        )}
        <ListItemText inset={!isSelected}>{label}</ListItemText>
      </MenuItem>
    );
  };

  return (
    <>
      <Chip
        size="small"
        variant="outlined"
        icon={<IconAnnotationGroup sx={{ fontSize: "14px !important" }} />}
        label={chipLabel}
        title={tooltipS}
        onClick={handleOpen}
        sx={{
          height: 24,
          fontSize: "0.75rem",
          cursor: "pointer",
          ...(!currentGroup && !isMixed && { color: "text.secondary" }),
          "& .MuiChip-label": { px: 0.75 },
          "& .MuiChip-icon": { ml: 0.5 },
        }}
      />

      <Menu
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        {renderItem(NO_ANNOTATION_GROUP_KEY, noGroupS, null)}
        {groups.map((group) => renderItem(group.id, group.name, group.id))}
        <Divider />
        <MenuItem onClick={handleNewGroup} dense>
          <ListItemIcon>
            <Add fontSize="small" />
          </ListItemIcon>
          <ListItemText>{newGroupS}</ListItemText>
        </MenuItem>
      </Menu>

      {openCreate && (
        <DialogCreateAnnotationGroup
          open
          annotationIds={annotationIds}
          onClose={() => setOpenCreate(false)}
        />
      )}
    </>
  );
}
