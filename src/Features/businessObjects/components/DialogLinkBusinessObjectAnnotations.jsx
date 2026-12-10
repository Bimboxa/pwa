import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";

import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItemButton,
  Typography,
} from "@mui/material";

import AnnotationTemplateIcon from "Features/annotations/components/AnnotationTemplateIcon";
import AvatarListing from "Features/listings/components/AvatarListing";

import useListings from "Features/listings/hooks/useListings";

import sortAnnotationTemplatesByOrder from "Features/annotations/utils/sortAnnotationTemplatesByOrder";

import { getLinkedTemplateIds } from "../utils/linkedTemplateIds";

// "Par gabarit" button of the "Annotations liées" section ("Quantités" tab):
// whole-template link of the business object (every annotation of the
// template in the scope, present and future). Lists the templates having
// annotations in the scope, not linked by template yet — multi-select,
// grouped by listing in the order of the Dessin popper (listings by rank,
// templates by orderIndex with their groups kept together).
// annotations: every annotation in scope; annotationTemplateById: templates
// index; spriteImage: the templates sprite (rows show the template icon and
// color, like the quantity cards); onLinkByTemplate(annotationTemplateIds).
export default function DialogLinkBusinessObjectAnnotations({
  open,
  businessObject,
  annotations,
  annotationTemplateById,
  spriteImage,
  onClose,
  onLinkByTemplate,
}) {
  // strings

  const templateTitleS = "Lier par gabarit";
  const emptyS = "Aucun gabarit à lier dans ce scope";
  const otherListingS = "Autres";
  const cancelS = "Annuler";
  const linkS = "Lier";

  // data — annotation listings of the scope, in the selector's rank order

  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const { value: listings } = useListings({
    filterByScopeId: selectedScopeId,
    filterByEntityModelType: "LOCATED_ENTITY",
  });

  // state

  const [selection, setSelection] = useState([]);

  useEffect(() => {
    if (open) setSelection([]);
  }, [open]);

  // helpers — templates with annotations in scope, not linked by template

  const templates = useMemo(() => {
    const linked = new Set(getLinkedTemplateIds(businessObject));
    const ids = new Set();
    (annotations ?? []).forEach((annotation) => {
      if (annotation.isMeshCell || !annotation.annotationTemplateId) return;
      ids.add(annotation.annotationTemplateId);
    });
    return [...ids]
      .filter((id) => !linked.has(id) && annotationTemplateById?.[id])
      .map((id) => annotationTemplateById[id]);
  }, [annotations, annotationTemplateById, businessObject]);

  // Same classification as the Dessin popper: one block per listing (rank
  // order), templates in their listing order. Templates of a listing out of
  // the scope's selector end in a last "Autres" block.
  const templateGroups = useMemo(() => {
    const templatesByListingId = new Map();
    templates.forEach((template) => {
      const key = template.listingId ?? null;
      if (!templatesByListingId.has(key)) templatesByListingId.set(key, []);
      templatesByListingId.get(key).push(template);
    });
    const groups = [];
    (listings ?? []).forEach((listing) => {
      const items = templatesByListingId.get(listing.id);
      if (!items) return;
      templatesByListingId.delete(listing.id);
      groups.push({
        key: listing.id,
        listing,
        templates: sortAnnotationTemplatesByOrder(items),
      });
    });
    const others = [...templatesByListingId.values()].flat();
    if (others.length > 0)
      groups.push({
        key: "__OTHERS__",
        listing: null,
        templates: sortAnnotationTemplatesByOrder(others),
      });
    return groups;
  }, [templates, listings]);

  // handlers

  function handleToggleTemplate(template) {
    setSelection((prev) =>
      prev.includes(template.id)
        ? prev.filter((id) => id !== template.id)
        : [...prev, template.id]
    );
  }

  function handleLink() {
    if (selection.length === 0) return;
    onLinkByTemplate(selection);
  }

  // render

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{templateTitleS}</DialogTitle>
      <DialogContent sx={{ px: 1, py: 0 }}>
        {templates.length === 0 ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ px: 2, py: 1 }}
          >
            {emptyS}
          </Typography>
        ) : (
          templateGroups.map((group) => (
            <Box key={group.key} sx={{ mb: 1 }}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  px: 2,
                  py: 0.75,
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                  bgcolor: "background.paper",
                }}
              >
                {group.listing && (
                  <AvatarListing listing={group.listing} size={22} />
                )}
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  sx={{ fontWeight: "bold", minWidth: 0 }}
                >
                  {group.listing
                    ? (group.listing.name ?? group.listing.label)
                    : otherListingS}
                </Typography>
              </Box>
              <List dense disablePadding>
                {group.templates.map((template) => {
                  const selected = selection.includes(template.id);
                  return (
                    <ListItemButton
                      key={template.id}
                      divider
                      selected={selected}
                      onClick={() => handleToggleTemplate(template)}
                      sx={{ gap: 1 }}
                    >
                      <AnnotationTemplateIcon
                        template={template}
                        size={20}
                        spriteImage={spriteImage}
                      />
                      <Typography
                        variant="body2"
                        noWrap
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          fontWeight: selected ? "bold" : "normal",
                        }}
                      >
                        {template.label}
                      </Typography>
                      <Checkbox
                        size="small"
                        checked={selected}
                        tabIndex={-1}
                        disableRipple
                        sx={{ p: 0 }}
                      />
                    </ListItemButton>
                  );
                })}
              </List>
            </Box>
          ))
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{cancelS}</Button>
        <Button
          variant="contained"
          disabled={selection.length === 0}
          onClick={handleLink}
        >
          {selection.length > 0 ? `${linkS} (${selection.length})` : linkS}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
