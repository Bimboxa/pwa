import { useState } from "react";

import { Box, Button, IconButton, Tooltip, Typography } from "@mui/material";
import { Add, ArrowBack as Back, Delete } from "@mui/icons-material";

import useUpdateBusinessObject from "../hooks/useUpdateBusinessObject";
import useSyncBusinessObjectsTagLinks from "../hooks/useSyncBusinessObjectsTagLinks";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import DialogAddMappingCategories from "Features/annotations/components/DialogAddMappingCategories";
import FieldQtyFormula from "./FieldQtyFormula";

import {
  addTagLinks,
  getTagLinks,
  removeTagLink,
  setTagLinkFormula,
} from "../utils/tagLinks";
import { getDefaultQtyFormula } from "../utils/qtyFormula";

// Sub-panel of the business object properties ("Quantités" tab, "Voir le
// détail" of "Configuration par tag"): the tags linked to the object
// (businessObject.tagLinks), one card per tag with its quantity formula.
// The tags offered are the ones carried by the annotation templates of the
// scope (scopeTags: the result of useScopeAnnotationTags). A tag link is a rule: "Mettre à jour les
// liens" links by template every template of the scope carrying a linked
// tag and applies the tag's formula to it; nothing is ever unlinked (removing
// a tag here keeps the template links it created).
// unit: the unit the object's quantity is read in; hasHoursBudget: tasks.
export default function PanelBusinessObjectTagLinks({
  businessObject,
  unit,
  hasHoursBudget,
  scopeTags,
  onBack,
}) {
  // strings

  const backS = "Retour aux quantités";
  const titleS = "Configuration par tag";
  const addS = "Ajouter des tags";
  const emptyS = "Aucun tag lié";
  const noTagsS = "Aucun tag défini sur les gabarits d'annotation du scope.";
  const helperS =
    "« Mettre à jour les liens » relie par gabarit tous les gabarits du scope portant un tag lié et leur applique la formule du tag. Aucun lien existant n'est retiré.";
  const removeS =
    "Retirer ce tag (les liens par gabarit existants sont conservés)";
  const syncS = "Mettre à jour les liens";

  // data

  const updateBusinessObject = useUpdateBusinessObject();
  const syncTagLinks = useSyncBusinessObjectsTagLinks();
  const {
    annotationTemplates,
    tags,
    tagByKey,
    mappingCategories,
    getTagLabel,
  } = scopeTags;

  // state

  const [openDialog, setOpenDialog] = useState(false);

  // helpers

  const tagLinks = getTagLinks(businessObject);
  const defaultFormula = getDefaultQtyFormula(unit);

  function getCountS(tagKey) {
    const count = tagByKey[tagKey]?.templatesCount ?? 0;
    if (count === 0) return "Aucun gabarit du scope ne porte ce tag";
    return `${count} gabarit${count > 1 ? "s" : ""} du scope`;
  }

  // handlers

  function handleAdd(tagKeys) {
    updateBusinessObject(businessObject.id, {
      tagLinks: addTagLinks(businessObject, tagKeys),
    });
  }

  function handleRemove(tagKey) {
    updateBusinessObject(businessObject.id, {
      tagLinks: removeTagLink(businessObject, tagKey),
    });
  }

  function handleFormulaChange(tagKey, formula) {
    updateBusinessObject(businessObject.id, {
      tagLinks: setTagLinkFormula(businessObject, tagKey, formula),
    });
  }

  function handleSync() {
    syncTagLinks({
      businessObjectIds: [businessObject.id],
      annotationTemplates,
      hasHoursBudget,
    });
  }

  // render

  return (
    <Box sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      {/* header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          p: 1,
          pl: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Tooltip title={backS} placement="top" arrow>
          <IconButton onClick={onBack}>
            <Back />
          </IconButton>
        </Tooltip>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" noWrap>
            {businessObject.label}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
            {titleS}
          </Typography>
        </Box>
      </Box>

      <Box
        sx={{
          overflowY: "auto",
          flex: 1,
          p: 1.5,
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {tags.length === 0 ? noTagsS : helperS}
        </Typography>

        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={<Add fontSize="small" />}
          disabled={tags.length === 0}
          onClick={() => setOpenDialog(true)}
          sx={{ textTransform: "none" }}
        >
          {addS}
        </Button>

        {tagLinks.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {emptyS}
          </Typography>
        ) : (
          tagLinks.map(({ tagKey, formula }) => (
            <WhiteSectionGeneric key={tagKey}>
              <Box sx={{ display: "flex", alignItems: "center" }}>
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ flex: 1, minWidth: 0, fontWeight: "bold" }}
                >
                  {getTagLabel(tagKey)}
                </Typography>
                <Tooltip title={removeS} placement="top" arrow>
                  <IconButton size="small" onClick={() => handleRemove(tagKey)}>
                    <Delete fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
              <Typography variant="body2" color="text.secondary" noWrap>
                {getCountS(tagKey)}
              </Typography>
              <FieldQtyFormula
                value={formula}
                defaultFormula={defaultFormula}
                onChange={(next) => handleFormulaChange(tagKey, next)}
                sx={{ mt: 1.5 }}
              />
            </WhiteSectionGeneric>
          ))
        )}

        {tagLinks.length > 0 && (
          <Button size="small" variant="contained" onClick={handleSync}>
            {syncS}
          </Button>
        )}
      </Box>

      <DialogAddMappingCategories
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        allMappingCategories={mappingCategories}
        currentCategories={tagLinks.map((item) => item.tagKey)}
        onAdd={handleAdd}
      />
    </Box>
  );
}
