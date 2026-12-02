import { useState } from "react";

import useCreateAnnotationTemplate from "../hooks/useCreateAnnotationTemplate";

import { Box, Typography } from "@mui/material";
import ButtonGeneric from "Features/layout/components/ButtonGeneric";
import FormAnnotationTemplateVariantBlock from "./FormAnnotationTemplateVariantBlock";
import BoxAlignToRight from "Features/layout/components/BoxAlignToRight";
import IconButtonClose from "Features/layout/components/IconButtonClose";
import {
  FILL_FIELDS,
  STROKE_FIELDS,
} from "Features/form/utils/styleFieldGroups";

import theme from "Styles/theme";

export default function SectionCreateAnnotationTemplateVariantBlock({
  onCreated,
  onCancel,
}) {
  // strings

  const titleS = "Nouveau gabarit";
  const createS = "Créer";
  const cancelS = "Annuler";

  // data

  const createAnnotationTemplate = useCreateAnnotationTemplate();

  // state

  const initialAnnotationTemplate = {
    type: "MARKER",
    fillColor: theme.palette.secondary.main,
    strokeColor: theme.palette.secondary.main,
    iconKey: "circle",
    label: "",
    isFromAnnotation: true,
    // color props locked by default: the template imposes them on annotations.
    // The stroke width (STROKE_WIDTH_FIELDS) stays unlocked on purpose.
    overrideFields: [...FILL_FIELDS, ...STROKE_FIELDS],
  };

  const [tempAnnotationTemplate, setTempAnnotationTemplate] = useState(
    initialAnnotationTemplate
  );

  console.log("debug_2611_tempAnnotationTemplate", tempAnnotationTemplate);

  // handlers

  async function handleCreate() {
    try {
      await createAnnotationTemplate(tempAnnotationTemplate);
    } catch (e) {
      console.log(
        "[SectionCreateAnnotationTemplateVariantBlock] error creating annotation template",
        e,
        tempAnnotationTemplate
      );
    } finally {
      if (onCreated) onCreated();
      setTempAnnotationTemplate(initialAnnotationTemplate);
    }
  }

  return (
    <Box sx={{}}>
      <BoxAlignToRight>
        <IconButtonClose onClose={onCancel} />
      </BoxAlignToRight>
      <Box sx={{ p: 2, pt: 0, pb: 1 }}>
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            bgcolor: "white",
            p: 1,
            borderRadius: 1,
          }}
        >
          <FormAnnotationTemplateVariantBlock
            annotationTemplate={tempAnnotationTemplate}
            onChange={setTempAnnotationTemplate}
          />
        </Box>

        <BoxAlignToRight sx={{ mt: 1 }}>
          <ButtonGeneric
            label={createS}
            onClick={handleCreate}
            disabled={!tempAnnotationTemplate.label}
            variant="contained"
            color="secondary"
            size="small"
          />
        </BoxAlignToRight>
      </Box>
    </Box>
  );
}
