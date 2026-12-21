import { useDispatch, useSelector } from "react-redux";

import {
  setHeight,
  setWaterHeight,
  setReturnTechnique,
  setIgnoreInteriorWalls,
  setProcedureOption,
} from "../annotationsAutoSlice";

import hasProcedureParams from "../utils/hasProcedureParams";
import getProcedureOptions from "../utils/getProcedureOptions";
import getProcedureParamsSplit from "../utils/getProcedureParamsSplit";

import { Box, Typography, FormControlLabel, Checkbox } from "@mui/material";

import FieldTextV2 from "Features/form/components/FieldTextV2";
import FieldNumberWithUnit from "Features/form/components/FieldNumberWithUnit";

/**
 * Parameters of an automated procedure (height, water level, options), driven
 * by the procedure's show* flags in appConfig. Shared by the "Dessin auto"
 * panel, the "Auto" popper and the annotation toolbar: they all edit the same
 * annotationsAuto slice state, which useAnnotationsAutoRun reads at launch
 * time.
 *
 * `row` lays the fields out inline (annotation toolbar), `hideHelperText`
 * drops the per-field description where vertical space is scarce, `mainOnly`
 * keeps the main parameters only (getProcedureParamsSplit) — the others are
 * then reached through the hypotheses dialog (DialogProcedureParams).
 *
 * Renders nothing when the procedure exposes no parameter.
 */
export default function SectionProcedureParams({
  procedure,
  dense = false,
  row = false,
  hideHelperText = false,
  mainOnly = false,
  sx,
}) {
  const dispatch = useDispatch();

  // data

  const height = useSelector((s) => s.annotationsAuto.height);
  const waterHeight = useSelector((s) => s.annotationsAuto.waterHeight);
  const returnTechnique = useSelector((s) => s.annotationsAuto.returnTechnique);
  const ignoreInteriorWalls = useSelector(
    (s) => s.annotationsAuto.ignoreInteriorWalls
  );
  const optionsByProcedureKey = useSelector(
    (s) => s.annotationsAuto.optionsByProcedureKey
  );

  // helpers

  const showHeightInput = procedure?.showHeightInput === true;
  const showCuvelageHeight = procedure?.showCuvelageHeight === true;
  const showWaterHeight = procedure?.showWaterHeight === true;
  const { mainOptions, hasMain } = getProcedureParamsSplit(procedure);
  const showReturnTechnique =
    !mainOnly && procedure?.showReturnTechnique === true;
  const options = mainOnly ? mainOptions : (procedure?.options ?? []);
  const optionValues = getProcedureOptions(procedure, optionsByProcedureKey);

  // handlers

  function handleHeightChange(value) {
    dispatch(setHeight(value));
  }

  // render

  if (!hasProcedureParams(procedure)) return null;
  if (mainOnly && !hasMain) return null;

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: row ? "row" : "column",
        flexWrap: row ? "wrap" : "nowrap",
        alignItems: row ? "center" : "stretch",
        gap: row ? 0.5 : dense ? 1 : 2,
        ...sx,
      }}
    >
      {showHeightInput && (
        <FieldTextV2
          value={height ?? ""}
          onChange={handleHeightChange}
          label="Hauteur (m)"
          options={{
            showAsSection: true,
            isNumber: true,
            changeOnBlur: true,
          }}
        />
      )}

      {showCuvelageHeight && (
        <FieldNumberWithUnit
          value={height}
          onChange={handleHeightChange}
          label="Hauteur cuvelage"
          unit="m"
          helperText={
            hideHelperText
              ? null
              : "Hauteur exprimée par rapport au fond de plan"
          }
        />
      )}

      {showWaterHeight && (
        <FieldNumberWithUnit
          value={waterHeight}
          onChange={(v) => dispatch(setWaterHeight(v))}
          label="Hauteur d'eau"
          unit="m"
          helperText={
            hideHelperText
              ? null
              : "Altitude absolue (scène 3D). Vide = ignorée"
          }
        />
      )}

      {showReturnTechnique && (
        <FormControlLabel
          control={
            <Checkbox
              checked={returnTechnique ?? true}
              onChange={(e) => dispatch(setReturnTechnique(e.target.checked))}
              size="small"
            />
          }
          label={<Typography variant="body2">Retour technique 1m</Typography>}
        />
      )}

      {showReturnTechnique && (
        <FormControlLabel
          control={
            <Checkbox
              checked={ignoreInteriorWalls ?? false}
              onChange={(e) =>
                dispatch(setIgnoreInteriorWalls(e.target.checked))
              }
              size="small"
            />
          }
          label={
            <Typography variant="body2">Ignorer les murs intérieurs</Typography>
          }
        />
      )}

      {options.map((option) =>
        option.type === "NUMBER" ? (
          <FieldNumberWithUnit
            key={option.key}
            value={optionValues[option.key]}
            onChange={(v) =>
              dispatch(
                setProcedureOption({
                  procedureKey: procedure.key,
                  key: option.key,
                  value: v,
                })
              )
            }
            label={option.label}
            unit={option.unit}
            helperText={hideHelperText ? null : option.helperText}
          />
        ) : (
          <FormControlLabel
            key={option.key}
            control={
              <Checkbox
                checked={optionValues[option.key]}
                onChange={(e) =>
                  dispatch(
                    setProcedureOption({
                      procedureKey: procedure.key,
                      key: option.key,
                      value: e.target.checked,
                    })
                  )
                }
                size="small"
              />
            }
            label={<Typography variant="body2">{option.label}</Typography>}
          />
        )
      )}
    </Box>
  );
}
