import {
  Box,
  Checkbox,
  FormControlLabel,
  TextField,
  Typography,
} from "@mui/material";

import FieldColorV2 from "Features/form/components/FieldColorV2";
import FieldLegendFillType from "Features/legend/components/FieldLegendFillType";
import FieldBusinessObjectUnit from "./FieldBusinessObjectUnit";
import FieldHoursRatioCompact from "./FieldHoursRatioCompact";
import FieldTaskGlobalLayer from "./FieldTaskGlobalLayer";

// Fields of the create / edit form of a business object — state:
// useBusinessObjectFormState (`form`). onSubmit: Enter in the name field.
export default function FormBusinessObjectFields({ form, onSubmit }) {
  const {
    features: {
      hasHoursBudget,
      hasColor,
      hasLegendStyle,
      hasQuantities,
      hasCode,
      hasTitleRows,
    },
    label,
    setLabel,
    code,
    setCode,
    color,
    setColor,
    fillType,
    setFillType,
    description,
    setDescription,
    unit,
    setUnit,
    refQtyText,
    setRefQtyText,
    isTitle,
    handleTitleChange,
    hoursRatioMode,
    handleHoursRatioModeChange,
    hoursRatioText,
    setHoursRatioText,
    hoursRatioUnit,
    setHoursRatioUnit,
    globalLayerId,
    setGlobalLayerId,
  } = form;

  // render

  return (
    <>
      <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
        {hasCode && (
          <TextField
            size="small"
            label="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            sx={{ width: 110, flexShrink: 0 }}
          />
        )}
        <TextField
          autoFocus
          fullWidth
          size="small"
          label="Nom"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && label) onSubmit?.();
          }}
        />
      </Box>
      <TextField
        fullWidth
        size="small"
        label="Description (optionnelle)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        multiline
        minRows={2}
        sx={{ mt: 2 }}
      />
      {hasTitleRows && (
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={isTitle}
              onChange={handleTitleChange}
            />
          }
          label={<Typography variant="body2">Titre (bandeau)</Typography>}
          sx={{ mt: 1, ml: 0 }}
        />
      )}
      {hasQuantities && !hasHoursBudget && (
        <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
          <TextField
            fullWidth
            size="small"
            label="Quantité de référence"
            value={refQtyText}
            onChange={(e) => setRefQtyText(e.target.value)}
          />
          {/* kind toggle (U / L / S fills the text) + free unit text */}
          <FieldBusinessObjectUnit
            unit={unit}
            onUnitChange={setUnit}
            width={100}
          />
        </Box>
      )}
      {hasHoursBudget && (
        <Box sx={{ mt: 2 }}>
          <FieldHoursRatioCompact
            text={hoursRatioText}
            onTextChange={setHoursRatioText}
            mode={hoursRatioMode}
            onModeChange={handleHoursRatioModeChange}
            unit={hoursRatioUnit}
            onUnitChange={setHoursRatioUnit}
          />
          <Box sx={{ mt: 2 }}>
            <FieldTaskGlobalLayer
              value={globalLayerId}
              onChange={setGlobalLayerId}
            />
          </Box>
        </Box>
      )}
      {hasColor && (
        <Box sx={{ mt: 2 }}>
          <FieldColorV2
            label="Couleur"
            value={color}
            onChange={setColor}
            options={{ showAsSection: true }}
          />
        </Box>
      )}
      {hasLegendStyle && (
        <Box sx={{ mt: 1 }}>
          <FieldLegendFillType
            value={fillType}
            onChange={setFillType}
            color={color}
          />
        </Box>
      )}
    </>
  );
}
