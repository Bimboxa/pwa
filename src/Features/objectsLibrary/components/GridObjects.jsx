import { Box } from "@mui/material";

import CardObject from "./CardObject";

export default function GridObjects({ objects, onPlace, onDelete }) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "repeat(2, 1fr)",
        gap: 1.5,
      }}
    >
      {objects.map((object) => (
        <CardObject
          key={object.id}
          object={object}
          onPlace={onPlace}
          onDelete={onDelete}
        />
      ))}
    </Box>
  );
}
