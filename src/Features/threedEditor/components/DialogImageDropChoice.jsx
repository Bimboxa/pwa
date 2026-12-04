import { Box, IconButton, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import LayersIcon from "@mui/icons-material/Layers";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import CardListingSourceOption from "Features/listings/components/CardListingSourceOption";

// Chooser shown when an image is dropped on the 3D scene while the scope
// already has a base map: the image either becomes a new base map, or is
// added as an IMAGE annotation on the base map it was dropped on
// (`baseMapName`; the option is hidden without a host base map).
export default function DialogImageDropChoice({
  open,
  onClose,
  baseMapName,
  canAddImage,
  onCreateBaseMap,
  onAddImage,
}) {
  // strings

  const titleS = "Que faire de cette image ?";
  const createTitleS = "Créer un fond de plan";
  const createSubtitleS = "L'image devient un nouveau fond de plan.";
  const addTitleS = "Ajouter l'image";
  const addSubtitleS = baseMapName
    ? `L'image est posée sur le fond de plan « ${baseMapName} ».`
    : "L'image est posée sur le fond de plan.";

  // render

  return (
    <DialogGeneric open={open} onClose={onClose} maxWidth={false}>
      <Box sx={{ p: 3, position: "relative" }}>
        <IconButton
          size="small"
          onClick={() => onClose?.()}
          sx={{ position: "absolute", top: 12, right: 12 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
        <Typography variant="h6" sx={{ mb: 3, pr: 4 }}>
          {titleS}
        </Typography>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 3,
          }}
        >
          <CardListingSourceOption
            title={createTitleS}
            subtitle={createSubtitleS}
            icon={LayersIcon}
            onClick={onCreateBaseMap}
          />
          {canAddImage && (
            <CardListingSourceOption
              title={addTitleS}
              subtitle={addSubtitleS}
              icon={AddPhotoAlternateIcon}
              onClick={onAddImage}
            />
          )}
        </Box>
      </Box>
    </DialogGeneric>
  );
}
