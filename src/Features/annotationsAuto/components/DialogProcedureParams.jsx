import { Box, Typography } from "@mui/material";

import DialogGeneric from "Features/layout/components/DialogGeneric";
import BoxFlexVStretch from "Features/layout/components/BoxFlexVStretch";
import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";
import WhiteSectionTitle from "Features/form/components/WhiteSectionTitle";
import SectionProcedureParams from "./SectionProcedureParams";
import ProcedureActionButtons from "./ProcedureActionButtons";

/**
 * Hypotheses dialog of a procedure, opened from the annotation toolbar band
 * (RowProcedureActionAuto), which only shows the main parameters inline: all
 * the parameters of the procedure, laid out as in the launch dialog
 * (DialogProcedureLaunch). Edits the same annotationsAuto slice state.
 *
 * Footer: the same reset / re-run / play actions as the toolbar band, over
 * the same sources, so the procedure can be (re)launched right after editing
 * its hypotheses. The dialog closes once a run is over.
 */
export default function DialogProcedureParams({
  open,
  onClose,
  procedure,
  baseMapId,
  sourceAnnotationIds,
}) {
  // strings

  const captionS = "Dessin auto";
  const paramsS = "Hypothèses";
  const launchS = "Lancer";

  // helpers

  const sourceIds = sourceAnnotationIds ?? [];

  // render

  if (!procedure) return null;

  return (
    <DialogGeneric
      open={open}
      onClose={onClose}
      width={420}
      title={
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              display: "block",
              fontSize: 10,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              lineHeight: 1.4,
            }}
          >
            {captionS}
          </Typography>
          <Typography variant="h6" noWrap sx={{ fontWeight: "bold" }}>
            {procedure.label}
          </Typography>
        </Box>
      }
    >
      <BoxFlexVStretch
        sx={{
          overflow: "auto",
          gap: 1,
          px: 2,
          pt: 2,
          pb: 2,
          bgcolor: "background.default",
        }}
      >
        <WhiteSectionGeneric>
          <WhiteSectionTitle sx={{ mb: 0.5 }}>{paramsS}</WhiteSectionTitle>
          <SectionProcedureParams procedure={procedure} dense />
        </WhiteSectionGeneric>
      </BoxFlexVStretch>

      {/* Footer: reset / re-run icons, then the labelled "Lancer" button */}
      {sourceIds.length > 0 && (
        <Box
          sx={{
            display: "flex",
            justifyContent: "flex-end",
            px: 2,
            py: 1.5,
            bgcolor: "background.default",
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <ProcedureActionButtons
            procedureKey={procedure.key}
            baseMapId={baseMapId}
            sourceAnnotationIds={sourceIds}
            playLabel={launchS}
            onRunDone={onClose}
          />
        </Box>
      )}
    </DialogGeneric>
  );
}
