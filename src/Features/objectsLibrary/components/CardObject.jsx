import { Box, Typography } from "@mui/material";
import { Category } from "@mui/icons-material";

import ButtonDeleteUserObject from "./ButtonDeleteUserObject";

// Grid card for one 3D object of the library. Clicking the card arms the
// placement of the object.
export default function CardObject({ object, onPlace, onDelete }) {
  return (
    <Box
      onClick={() => onPlace(object)}
      sx={{
        border: (theme) => `1px solid ${theme.palette.divider}`,
        borderRadius: 2,
        overflow: "hidden",
        cursor: "pointer",
        transition: "box-shadow 0.15s, border-color 0.15s",
        "&:hover": { boxShadow: 3, borderColor: "primary.main" },
      }}
    >
      <Box
        sx={{
          position: "relative",
          aspectRatio: "1 / 1",
          bgcolor: "action.hover",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {object.thumbnailUrl ? (
          <Box
            component="img"
            src={object.thumbnailUrl}
            alt={object.label}
            sx={{ width: "70%", height: "70%", objectFit: "contain" }}
          />
        ) : (
          <Category sx={{ fontSize: 48, color: "text.disabled" }} />
        )}
        {object.isUserObject && (
          <ButtonDeleteUserObject
            object={object}
            onDelete={onDelete}
            sx={{
              position: "absolute",
              top: 4,
              right: 4,
              bgcolor: "background.paper",
              boxShadow: 1,
              "&:hover": { bgcolor: "background.paper", color: "error.main" },
            }}
          />
        )}
      </Box>

      {/* label + variant, one line each. The variant line is always rendered
          (empty when the object declares none) to keep card heights uniform. */}
      <Box sx={{ p: 1, minWidth: 0 }}>
        <Typography
          variant="body2"
          noWrap
          sx={{ fontWeight: "bold", lineHeight: 1.25 }}
        >
          {object.label}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{ display: "block", lineHeight: 1.25, minHeight: "1.25em" }}
        >
          {object.labelVariant ?? ""}
        </Typography>
      </Box>
    </Box>
  );
}
