import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";

import { IconButton, Tooltip } from "@mui/material";
import {
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
} from "@mui/icons-material";

import db from "App/db/db";
import FieldTextV2 from "Features/form/components/FieldTextV2";
import hasAnnotationSubLabel from "../utils/hasAnnotationSubLabel";
import useAnnotationLabelEdit from "../hooks/useAnnotationLabelEdit";

// Editable annotation label (used a.o. to name "Profil" annotations picked in
// the elevation section editor). Committed on blur. Which record the label
// lives on (annotation, detail baseMap, business object, source section
// mark): see useAnnotationLabelEdit.
export default function FieldAnnotationLabel({ annotation }) {
  const dispatch = useDispatch();

  // strings

  const showLabelS = "Afficher l'étiquette";
  const hideLabelS = "Masquer l'étiquette";

  // data

  const {
    fieldLabel,
    value,
    commit: handleChange,
  } = useAnnotationLabelEdit(annotation);

  // helpers — show / hide toggle only for annotations with a sub-label
  // (same predicate as the Etiquette panel).

  const canToggleLabel = hasAnnotationSubLabel(annotation);
  const showLabel = Boolean(annotation?.showLabel);

  // handlers

  async function handleToggleShowLabel() {
    if (!annotation?.id) return;
    await db.annotations.update(annotation.id, { showLabel: !showLabel });
    dispatch(triggerAnnotationsUpdate());
  }

  // render

  const endAction = canToggleLabel ? (
    <Tooltip title={showLabel ? hideLabelS : showLabelS}>
      <IconButton size="small" onClick={handleToggleShowLabel}>
        {showLabel ? (
          <VisibilityIcon fontSize="small" />
        ) : (
          <VisibilityOffIcon fontSize="small" />
        )}
      </IconButton>
    </Tooltip>
  ) : null;

  return (
    <FieldTextV2
      label={fieldLabel}
      value={value}
      onChange={handleChange}
      options={{ showAsField: true, changeOnBlur: true, hideMic: true, endAction }}
    />
  );
}
