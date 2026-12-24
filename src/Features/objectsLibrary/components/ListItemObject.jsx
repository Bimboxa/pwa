import { Box, Typography } from "@mui/material";
import { Category } from "@mui/icons-material";

import ButtonDeleteUserObject from "./ButtonDeleteUserObject";

// List-row variant for one 3D object of the library. Clicking the row arms the
// placement of the object.
export default function ListItemObject({ object, onPlace, onDelete }) {
  return (
    <Box
      onClick={() => onPlace(object)}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        p: 1,
        border: (theme) => `1px solid ${theme.palette.divider}`,
        borderRadius: 2,
        cursor: "pointer",
        transition: "box-shadow 0.15s, border-color 0.15s",
        "&:hover": { boxShadow: 2, borderColor: "primary.main" },
      }}
    >
      <Box
        sx={{
          width: 48,
          height: 48,
          borderRadius: 1.5,
          bgcolor: "action.hover",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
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
          <Category sx={{ color: "text.disabled" }} />
        )}
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }} noWrap>
          {object.label}
        </Typography>
        {object.labelVariant && (
          <Typography variant="caption" color="text.secondary" noWrap>
            {object.labelVariant}
          </Typography>
        )}
      </Box>
      {object.isUserObject && (
        <ButtonDeleteUserObject object={object} onDelete={onDelete} />
      )}
    </Box>
  );
}
