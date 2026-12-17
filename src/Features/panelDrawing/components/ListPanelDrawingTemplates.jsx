import { useState } from "react";
import { useSelector } from "react-redux";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { Box, ListItemButton, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";

import RowPanelDrawingTemplate from "./RowPanelDrawingTemplate";
import ListAnnotationTemplatesGrouped from "Features/annotations/components/ListAnnotationTemplatesGrouped";
import DialogCreateAnnotationTemplate from "Features/annotations/components/DialogCreateAnnotationTemplate";
import EmptyStateCreateAnnotationTemplate from "Features/annotations/components/EmptyStateCreateAnnotationTemplate";
import HotkeyCap from "Features/commandsToolbar/components/HotkeyCap";
import SectionListingProcedures from "Features/annotationsAuto/components/SectionListingProcedures";
import SectionListingPluginProcedures from "Features/plugins/components/SectionListingPluginProcedures";
import RowOrphanAnnotations from "Features/mapEditor/components/RowOrphanAnnotations";
import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useLinkedListings from "Features/listings/hooks/useLinkedListings";
import BandAiSessionRunning from "Features/aiSessions/components/BandAiSessionRunning";
import activeListingCardSx from "Features/popperMapListings/utils/activeListingCardSx";

// ---------------------------------------------------------------------------
// ListPanelDrawingTemplates — template rows of the active listing (grouped by
// groupLabel), with DnD reorder and the "Nouveau gabarit" add row. Eye-hidden
// templates stay listed greyed.
// ---------------------------------------------------------------------------

function SortableRow({ dimmed = false, ...props }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.annotationTemplate.id });

  const sortableStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging || dimmed ? 0.4 : 1,
  };

  const RowComponent = props.RowComponent ?? RowPanelDrawingTemplate;

  return (
    <RowComponent
      {...props}
      sortableRef={setNodeRef}
      sortableStyle={sortableStyle}
      sortableAttributes={attributes}
      dragListeners={listeners}
    />
  );
}

export default function ListPanelDrawingTemplates({ listingId, qtiesById }) {
  // data

  const templates = useAnnotationTemplates({
    filterByListingId: listingId,
    sortByOrder: true,
  });
  const spriteImage = useAnnotationSpriteImage();
  const selectedBaseMapId = useSelector((s) => s.mapEditor.selectedBaseMapId);
  const { isLinkedListing } = useLinkedListings();

  // state

  const [openCreateDialog, setOpenCreateDialog] = useState(false);

  // helpers

  const dndEnabled = true;
  // Card accent: the listing's (secondary, or the "other scope" colour of
  // a linked listing) — same as its selected row / band above.
  const accent = isLinkedListing(listingId)
    ? "listingFromOtherScope.main"
    : "secondary.main";

  // render - empty listing: explicit create-first-template section instead
  // of rows + the dashed add row (`templates` is undefined while loading).

  if (templates && templates.length === 0) {
    return (
      <>
        {/* Orphan annotations (every template deleted): the row is the only
            way left to find them. */}
        <RowOrphanAnnotations
          listingId={listingId}
          variant="panel"
          sx={{ mb: 1.5, borderBottom: "1px solid", borderColor: "divider" }}
        />
        <EmptyStateCreateAnnotationTemplate listingId={listingId} />
      </>
    );
  }

  const rows = (
    <ListAnnotationTemplatesGrouped
      listingId={listingId}
      templates={templates}
      readOnly={isLinkedListing(listingId)}
      canManageGroups={!isLinkedListing(listingId)}
      headerPl={3}
      dividerMx={2}
      rowHeight={40}
      renderTemplate={(item, { dimmed }) => {
        if (item?.isDivider) return null;
        return (
          <SortableRow
            key={item.id}
            annotationTemplate={item}
            listingId={listingId}
            qties={qtiesById?.[item.id]}
            spriteImage={spriteImage}
            dndEnabled={dndEnabled}
            dimmed={dimmed}
          />
        );
      }}
    />
  );

  // Templates card of the active listing: the white accent card of its
  // selected row / band above (BandActiveListing, same inset), so the
  // templates read as the listing's.
  return (
    <Box
      sx={{
        mx: 1,
        mt: 1,
        overflow: "hidden",
        ...activeListingCardSx(accent),
      }}
    >
      {rows}

      {/* « Annot. sans gabarit » (orphan annotations of the listing) */}
      <RowOrphanAnnotations listingId={listingId} variant="panel" />

      {/* + Nouveau gabarit */}
      <ListItemButton
        onClick={() => setOpenCreateDialog(true)}
        sx={{
          pl: 2,
          pr: 1,
          py: 1,
          alignItems: "center",
          borderTop: "1px solid",
          borderColor: "divider",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 24,
            height: 24,
            mr: 1,
          }}
        >
          <Box
            sx={{
              width: 18,
              height: 18,
              border: "1.5px dashed",
              borderColor: "panel.textLight",
              borderRadius: 0.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Add sx={{ fontSize: 12, color: "panel.textLight" }} />
          </Box>
        </Box>
        <Typography variant="body2" color="panel.textLight">
          Nouveau gabarit
        </Typography>
        {/* Hotkey of the « Nouveau gabarit » command. */}
        <HotkeyCap sx={{ color: "panel.textLight", opacity: 1 }}>N</HotkeyCap>
      </ListItemButton>

      {/* procedures linked to the listing ("Dessin auto"), below the add row */}
      <SectionListingProcedures
        listingId={listingId}
        baseMapId={selectedBaseMapId}
      />

      {/* procedures a plugin runs for its own listing — self-hiding */}
      <SectionListingPluginProcedures
        listingId={listingId}
        sx={{ mx: 1, mb: 1 }}
      />

      {/* AI session running on the listing ("Détection auto") */}
      <BandAiSessionRunning listingId={listingId} sx={{ mx: 1, mb: 1 }} />

      {openCreateDialog && (
        <DialogCreateAnnotationTemplate
          open={openCreateDialog}
          onClose={() => setOpenCreateDialog(false)}
          listingId={listingId}
        />
      )}
    </Box>
  );
}
