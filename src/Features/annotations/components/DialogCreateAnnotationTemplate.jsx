import { useState } from "react";

import useCreateAnnotationTemplate from "../hooks/useCreateAnnotationTemplate";
import useAnnotationTemplateGroupActions from "../hooks/useAnnotationTemplateGroupActions";
import useLogAppEvent from "Features/appLog/hooks/useLogAppEvent";

import FormAnnotationTemplateVariantBlock from "./FormAnnotationTemplateVariantBlock";
import SelectorAnnotationTemplateGroup from "./SelectorAnnotationTemplateGroup";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import DialogGeneric from "Features/layout/components/DialogGeneric";
import ButtonInPanelV2 from "Features/layout/components/ButtonInPanelV2";
import {
  FILL_FIELDS,
  STROKE_FIELDS,
} from "Features/form/utils/styleFieldGroups";

import {
  DialogTitle,
  Box,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import FieldTextV2 from "Features/form/components/FieldTextV2";
import { getDefaultsForShape } from "Features/annotations/constants/drawingShapeConfig";

// "Gabarit" / "Groupe" toggle at the top (opens on "Gabarit"): on "Groupe" the
// dialog creates an empty template group in the listing instead of a
// template — the form is reduced to the name.
// templateDefaults: optional props merged into the initial draft (e.g. the
// isBusinessObjectAnnotation flag of a business-objects listing's templates,
// or the whole draft of « Annotation → Modèle »).
// onCreated: optional, called with the saved template (not for a group).
export default function DialogCreateAnnotationTemplate({
  open,
  onClose,
  listingId,
  templateDefaults,
  onCreated,
}) {
  // strings

  const createS = "Créer";
  const templateS = "Gabarit";
  const groupS = "Groupe";
  const groupHelperS = "Un groupe rassemble des gabarits sous un même titre.";

  // data

  const createAnnotationTemplate = useCreateAnnotationTemplate();
  const { createGroup } = useAnnotationTemplateGroupActions();
  const logAppEvent = useLogAppEvent();

  // state

  const initialAnnotationTemplate = {
    drawingShape: "POLYGON",
    label: "",
    isFromAnnotation: true,
    ...getDefaultsForShape("POLYGON"),
    // color props locked by default: the template imposes them on annotations.
    // The stroke width (STROKE_WIDTH_FIELDS) stays unlocked on purpose.
    overrideFields: [...FILL_FIELDS, ...STROKE_FIELDS],
    ...(templateDefaults ?? {}),
  };

  const [tempAnnotationTemplate, setTempAnnotationTemplate] = useState(
    initialAnnotationTemplate
  );

  const [isGroup, setIsGroup] = useState(false);

  // helpers

  const title = isGroup ? "Nouveau groupe" : "Nouveau gabarit";

  // "Groupe" row under the label: an existing group of the listing, or a new
  // one (created with the template, which is its first member).
  const groupField = (
    <WhiteSectionGeneric>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
          {groupS}
        </Typography>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <SelectorAnnotationTemplateGroup
            value={tempAnnotationTemplate?.groupLabel}
            onChange={(groupLabel) =>
              handleChange({ ...tempAnnotationTemplate, groupLabel })
            }
            listingId={listingId}
          />
        </Box>
      </Box>
    </WhiteSectionGeneric>
  );

  // handlers

  function handleChange(annotationTemplate) {
    setTempAnnotationTemplate(annotationTemplate);
  }

  function handleKindChange(e, kind) {
    // exclusive toggle: a click on the selected button sends null
    if (kind) setIsGroup(kind === "GROUP");
  }

  function handleClose() {
    setTempAnnotationTemplate(null);
    onClose();
  }

  async function handleCreate() {
    if (isGroup) {
      await createGroup(listingId, tempAnnotationTemplate?.label);
      onClose();
      return;
    }
    const createdTemplate = await createAnnotationTemplate(
      tempAnnotationTemplate,
      { listingId }
    );
    logAppEvent("ANNOTATION_TEMPLATE_CREATED", {
      name: tempAnnotationTemplate?.label,
    });
    if (createdTemplate) await onCreated?.(createdTemplate);
    onClose();
  }

  return (
    <DialogGeneric open={open} onClose={onClose} width="350px">
      <DialogTitle>{title}</DialogTitle>
      <Box sx={{ bgcolor: "background.default", width: 1 }}>
        {/* Gabarit / Groupe — a group needs a listing to live in */}
        {Boolean(listingId) && (
          <Box sx={{ px: 1, pt: 1 }}>
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={isGroup ? "GROUP" : "TEMPLATE"}
              onChange={handleKindChange}
              sx={{
                bgcolor: "background.paper",
                "& .MuiToggleButton-root": { py: 0.5, textTransform: "none" },
              }}
            >
              <ToggleButton value="TEMPLATE">{templateS}</ToggleButton>
              <ToggleButton value="GROUP">{groupS}</ToggleButton>
            </ToggleButtonGroup>
          </Box>
        )}
        {isGroup ? (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 1,
              width: 1,
              p: 1,
            }}
          >
            <FieldTextV2
              label="Libellé"
              value={tempAnnotationTemplate?.label ?? ""}
              onChange={(label) =>
                handleChange({ ...tempAnnotationTemplate, label })
              }
              options={{
                fullWidth: true,
                placeholder: "Nom du groupe",
                showAsField: true,
                autoFocus: true,
              }}
            />
            <Typography variant="caption" color="text.secondary">
              {groupHelperS}
            </Typography>
          </Box>
        ) : (
          <FormAnnotationTemplateVariantBlock
            annotationTemplate={tempAnnotationTemplate}
            onChange={handleChange}
            compact
            slotAfterLabel={listingId ? groupField : null}
          />
        )}
      </Box>

      <ButtonInPanelV2
        onClick={handleCreate}
        label={createS}
        variant="contained"
        disabled={!tempAnnotationTemplate?.label?.trim()}
      />
    </DialogGeneric>
  );
}
