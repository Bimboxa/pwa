import { IconButton, Tooltip } from "@mui/material";
import { DeleteOutline } from "@mui/icons-material";

// Removes a model the user added to the 3D library (shown on user models
// only). Objects already placed in a project keep their own copy of the glb.
export default function ButtonDeleteUserObject({ object, onDelete, sx }) {
  // strings

  const deleteS = "Retirer de la bibliothèque";

  // render

  return (
    <Tooltip title={deleteS}>
      <IconButton
        size="small"
        onClick={(e) => {
          e.stopPropagation();
          onDelete(object);
        }}
        sx={sx}
      >
        <DeleteOutline fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}
