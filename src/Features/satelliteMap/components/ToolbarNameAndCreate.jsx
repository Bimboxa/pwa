import { useState } from "react";

import { Paper, TextField } from "@mui/material";

import ButtonGeneric from "Features/layout/components/ButtonGeneric";

export default function ToolbarNameAndCreate({
  listing,
  onCreate,
  isCreating,
}) {
  // strings

  const placeholder = "Nom du fond de plan";
  const createS = "Créer";

  // state

  const [name, setName] = useState("");

  // helpers

  const disabled = name.length === 0 || isCreating;

  // handlers

  function handleNameChange(e) {
    setName(e.target.value);
  }

  function handleCreateClick() {
    onCreate?.({ name, listing });
  }

  // render

  return (
    <Paper
      sx={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        p: 1,
      }}
    >
      {/* The field takes the room left by the button (never the reverse:
          on a phone the button label must stay whole). */}
      <TextField
        size="small"
        placeholder={placeholder}
        value={name}
        onChange={handleNameChange}
        sx={{ flex: "1 1 auto", minWidth: 0 }}
      />
      <ButtonGeneric
        sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
        label={createS}
        variant="contained"
        color="secondary"
        disabled={disabled}
        loading={isCreating}
        onClick={handleCreateClick}
      />
    </Paper>
  );
}
