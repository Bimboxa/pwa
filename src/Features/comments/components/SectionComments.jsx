import { useDispatch, useSelector, useStore } from "react-redux";

import {
  setIsLocatingComment,
  setOpenDialogCreateCommentListing,
} from "../commentsSlice";

import { Box, Button, Tooltip, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import AddLocationAltOutlinedIcon from "@mui/icons-material/AddLocationAltOutlined";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";

import useScopeWording from "Features/scopes/hooks/useScopeWording";
import SectionCommentListings from "./SectionCommentListings";
import ListSortableComments from "./ListSortableComments";

import useCanEditComments from "../hooks/useCanEditComments";
import startAddCommentService from "../services/startAddCommentService";

import activeListingCardSx from "Features/popperMapListings/utils/activeListingCardSx";

// Management of the infos, shared by the left panel of the Infos module
// (PanelComments) and the "Infos" side of the popper (PopperMapListings),
// organised like a business-objects module: the infos listings block on top
// (SectionCommentListings), the two creation buttons in the grey area, then
// the infos of the displayed listing in a white accent card
// (ListSortableComments — drag and drop reorders them).
// `commentListings` / `selectedListing` / `comments` / `loading`: from the
// host (useCommentListings + useComments).
export default function SectionComments({
  commentListings,
  selectedListing,
  comments,
  loading = false,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const scopeW = useScopeWording();
  const noListingS = `Commencez par créer une liste d'infos : elle regroupe les infos qui guideront la lecture ${scopeW.ofThe}.`;
  const createListingS = "Créer une liste";
  const addS = "Info";
  const addLocatedS = "Info localisée";
  const addTitleS = "Ajoute une info avec la vue affichée";
  const addLocatedTitleS =
    "Ajoute une info épinglée sur un point du plan ou de la vue 3D";
  const addLocatedUnavailableS =
    "Info localisée : disponible dans les modules affichant le plan ou la 3D";
  const emptyS =
    "Aucune info. Cadrez la vue (2D ou 3D), puis ajoutez une info : elle mémorise le contexte de visualisation.";

  // data

  const { canEdit, canLocate } = useCanEditComments();
  const isLocating = useSelector((s) => s.comments.isLocating);

  // handlers

  function handleAdd(located) {
    // a second click on the armed "located" button disarms the pick
    if (located && isLocating) {
      dispatch(setIsLocatingComment(false));
      return;
    }
    startAddCommentService({ located, dispatch, store });
  }

  // render

  if (!selectedListing) {
    if (loading) return null;
    return (
      <Box sx={{ px: 2, py: 1.5, bgcolor: "background.default", flex: 1 }}>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
          {noListingS}
        </Typography>
        {canEdit && (
          <Button
            variant="contained"
            size="small"
            startIcon={<PlaylistAddIcon />}
            onClick={() => dispatch(setOpenDialogCreateCommentListing(true))}
          >
            {createListingS}
          </Button>
        )}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
        bgcolor: "background.default",
      }}
    >
      <Box sx={{ flexShrink: 0 }}>
        <SectionCommentListings
          commentListings={commentListings}
          selectedListing={selectedListing}
          canEdit={canEdit}
        />
      </Box>

      {canEdit && (
        <Box sx={{ display: "flex", gap: 1, px: 1, pb: 1, flexShrink: 0 }}>
          <Tooltip
            title={canLocate ? addLocatedTitleS : addLocatedUnavailableS}
            arrow
          >
            {/* span: the tooltip still shows on the disabled button */}
            <Box
              component="span"
              sx={{ display: "flex", flex: 1, minWidth: 0 }}
            >
              <Button
                variant={isLocating ? "contained" : "outlined"}
                color="secondary"
                size="small"
                disabled={!canLocate}
                startIcon={<AddLocationAltOutlinedIcon />}
                onClick={() => handleAdd(true)}
                sx={{
                  flex: 1,
                  minWidth: 0,
                  bgcolor: isLocating ? undefined : "background.paper",
                }}
              >
                {addLocatedS}
              </Button>
            </Box>
          </Tooltip>
          <Tooltip title={addTitleS} arrow>
            <Box component="span" sx={{ display: "flex" }}>
              <Button
                variant="outlined"
                color="secondary"
                size="small"
                disabled={isLocating}
                startIcon={<AddIcon />}
                onClick={() => handleAdd(false)}
                sx={{ bgcolor: "background.paper" }}
              >
                {addS}
              </Button>
            </Box>
          </Tooltip>
        </Box>
      )}

      {/* Scrollable grey area holding the infos card of the listing. */}
      <Box sx={{ overflowY: "auto", flex: 1, minHeight: 0, pb: 1 }}>
        <Box
          sx={{
            mx: 1,
            overflow: "clip",
            ...activeListingCardSx("secondary.main"),
          }}
        >
          {comments.length ? (
            <ListSortableComments comments={comments} canEdit={canEdit} />
          ) : (
            <Typography
              variant="body2"
              sx={{ color: "text.secondary", px: 1.5, py: 1 }}
            >
              {emptyS}
            </Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
}
