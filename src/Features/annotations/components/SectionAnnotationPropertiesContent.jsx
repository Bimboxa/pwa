import { Box, Typography } from "@mui/material";

import WhiteSectionGeneric from "Features/form/components/WhiteSectionGeneric";

import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";

import {
  resolveDrawingShape,
  getConfigurableProps,
} from "Features/annotations/constants/drawingShapeConfig";

import FieldAnnotationPreview from "./FieldAnnotationPreview";
import FieldAnnotationHeight from "./FieldAnnotationHeight";
import SectionAnnotationQties from "./SectionAnnotationQties";
import SectionAnnotationPentes from "./SectionAnnotationPentes";
import SectionAnnotationCalepinage from "./SectionAnnotationCalepinage";
import SectionAnnotationOpenings from "./SectionAnnotationOpenings";
import ButtonAnnotationTemplate from "./ButtonAnnotationTemplate";
import SectionAnnotationTransform from "./SectionAnnotationTransform";
import SectionAnnotationCote from "./SectionAnnotationCote";
import FieldAnnotationFill from "./FieldAnnotationFill";
import FieldAnnotationBorder from "./FieldAnnotationBorder";
import { BORDER_ANNOTATION_TYPES } from "../utils/getAnnotationBorderConfig";
import FieldAnnotationBand from "./FieldAnnotationBand";
import { BAND_ANNOTATION_TYPES } from "../utils/getAnnotationBandConfig";
import FieldAnnotationTermination from "./FieldAnnotationTermination";
import { TERMINATION_ANNOTATION_TYPES } from "../utils/getAnnotationTerminationConfig";
import FieldAnnotationStroke from "./FieldAnnotationStroke";
import FieldAnnotationStrokeWidth from "./FieldAnnotationStrokeWidth";
import FieldAnnotationIsEraser from "./FieldAnnotationIsEraser";
import FieldAnnotationIsExt from "./FieldAnnotationIsExt";
import FieldAnnotationIsLayer from "./FieldAnnotationIsLayer";
import FieldAnnotationIsProfile from "./FieldAnnotationIsProfile";
import SectionAnnotationProfileLines from "./SectionAnnotationProfileLines";
import FieldAnnotationSubtractOnContact from "./FieldAnnotationSubtractOnContact";
import FieldAnnotationHiddenIn3d from "./FieldAnnotationHiddenIn3d";
import FieldAnnotationLabel from "./FieldAnnotationLabel";
import FieldAnnotationLabelStub from "./FieldAnnotationLabelStub";
import FieldAnnotationLabelSize from "./FieldAnnotationLabelSize";
import FieldAnnotationOffsetLine from "./FieldAnnotationOffsetLine";
import FieldAnnotationDetailSize from "./FieldAnnotationDetailSize";
import FieldsAnnotationDisc from "./FieldsAnnotationDisc";
import FieldAnnotationLinearLayout from "./FieldAnnotationLinearLayout";
import FieldAnnotationOpening from "./FieldAnnotationOpening";
import FieldAnnotationArrows from "./FieldAnnotationArrows";
import FieldAnnotationFreeText from "./FieldAnnotationFreeText";
import FieldAnnotationTextContent from "./FieldAnnotationTextContent";
import FieldAnnotationImage from "./FieldAnnotationImage";
import FieldAnnotationTable from "Features/tableAnnotations/components/FieldAnnotationTable";
import FieldAnnotationNomenclatureItem from "Features/annotationNomenclatures/components/FieldAnnotationNomenclatureItem";
import { isNomenclatureItem } from "Features/annotationNomenclatures/utils/nomenclaturePredicates";
import FieldAnnotationTextContentType from "Features/drawnTitleBlocks/components/FieldAnnotationTextContentType";
import FieldImageAnnotationDetails from "Features/imageAnnotations/components/FieldImageAnnotationDetails";
import FieldAnnotationOpacity from "./FieldAnnotationOpacity";
import FieldAnnotationObject3DOpacity from "./FieldAnnotationObject3DOpacity";

import { OFFSET_LINE_ANNOTATION_TYPES } from "Features/annotations/utils/getAnnotationOffsetLineConfig";
import isOpeningAnnotation from "Features/annotations/utils/isOpeningAnnotation";
import SectionAnnotationPathArray from "Features/pathArray/components/SectionAnnotationPathArray";
import SectionAnnotationSystem from "Features/systems/components/SectionAnnotationSystem";

// hideOverview: the hosting panel renders the preview / height / quantities
// card and the label field itself, above the tabs (panel annotation subview)
// — skip them here to avoid the duplicate.
export default function SectionAnnotationPropertiesContent({
  annotation,
  hideOverview,
}) {
  // data

  const updateAnnotation = useUpdateAnnotation();

  // helpers

  const type = annotation?.type;
  const overrideFields = annotation?.annotationTemplate?.overrideFields;

  // Resolve from the template first (a face drawn in 3D from a POLYGON
  // template is a POLYLINE row without drawingShape: its colour follows the
  // template's « Remplissage », so that is the section to show), then from
  // the annotation itself, not from its type alone: shapes that share a type
  // with another shape (or carry their own, like RULER) would otherwise fall
  // back to the wrong section set.
  const drawingShape =
    resolveDrawingShape(annotation?.annotationTemplate) ??
    resolveDrawingShape(annotation);
  const configurableProps = getConfigurableProps(drawingShape);
  // FREE_TEXT: a pure text box — no overview / label / profile / eraser, its
  // colors live in its own style cards (skip the fill section).
  const isFreeText = configurableProps.includes("fontFamily");
  // TABLE: a table of texts — same rule, its content and style are edited in
  // the table editor (FieldAnnotationTable).
  const isTable = type === "TABLE";
  // Nomenclature item (a LABEL): its number is the one of its row, only the
  // pointer style is its own.
  const isItem = isNomenclatureItem(annotation);
  const isTextual = isFreeText || isTable;
  const showFill =
    !isTextual &&
    (configurableProps.includes("fillColor") ||
      configurableProps.includes("fillOpacity"));
  const showStroke = configurableProps.includes("strokeColor");
  const showStrokeWidth = configurableProps.includes("strokeWidth");
  const showOffsetLine =
    OFFSET_LINE_ANNOTATION_TYPES.includes(type) &&
    !isOpeningAnnotation(annotation);

  // handlers

  async function handleHeightChange(updatedAnnotation) {
    if (!updatedAnnotation?.id) return;
    await updateAnnotation({
      id: updatedAnnotation.id,
      height: updatedAnnotation.height,
    });
  }

  // LINEAR_LAYOUT: band width L (bar length, meters) — replaces the height
  // field (same rule as the edit toolbar).
  async function handleWidthChange(updatedAnnotation) {
    if (!updatedAnnotation?.id) return;
    await updateAnnotation({
      id: updatedAnnotation.id,
      width: updatedAnnotation.width,
    });
  }

  // render

  return (
    <>
      {!hideOverview && !isTextual && (
        <Box sx={{ display: "flex", gap: 1, p: 1, width: 1 }}>
          <Box
            sx={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FieldAnnotationPreview annotation={annotation} imageHeight={80} />
          </Box>
          <Box
            sx={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
            }}
          >
            {type !== "LINEAR_LAYOUT" && (
              <FieldAnnotationHeight
                annotation={annotation}
                onChange={handleHeightChange}
              />
            )}
            <SectionAnnotationQties annotation={annotation} />
          </Box>
        </Box>
      )}

      <SectionAnnotationPentes annotation={annotation} />

      <SectionAnnotationCalepinage annotation={annotation} />

      <Box sx={{ p: 1, width: 1 }}>
        <ButtonAnnotationTemplate
          annotation={annotation}
          bgcolor="white"
          fullWidth
        />
      </Box>

      <Box
        sx={{
          width: 1,
          p: 1,
          gap: 1,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {!hideOverview && !isTextual && !isItem && (
          <FieldAnnotationLabel annotation={annotation} />
        )}
        {isItem && <FieldAnnotationNomenclatureItem annotation={annotation} />}
        {/* Standalone LABEL: no Etiquette tab, the leader stub lives here. */}
        {type === "LABEL" && !isItem && (
          <FieldAnnotationLabelStub
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {/* Standalone LABEL: "Taille fixe" (FREE_TEXT display rules). */}
        {type === "LABEL" && !isItem && (
          <FieldAnnotationLabelSize
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {/* DETAIL: text size of the bubble (page points of the print zone). */}
        {type === "DETAIL" && (
          <FieldAnnotationDetailSize
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {drawingShape === "CIRCULATION" && (
          <FieldAnnotationArrows annotation={annotation} />
        )}
        {drawingShape === "OPENING" && (
          <FieldAnnotationOpening
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {isFreeText && <FieldAnnotationTextContent annotation={annotation} />}
        {/* « Contenu » read by the drawn title blocks (field, computed value
            or referential). */}
        {isFreeText && (
          <FieldAnnotationTextContentType annotation={annotation} />
        )}
        {isFreeText && <FieldAnnotationFreeText annotation={annotation} />}
        {isTable && <FieldAnnotationTable annotation={annotation} />}
        {/* Style (fill / stroke) before the dimensions. */}
        {showFill && (
          <FieldAnnotationFill
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {BORDER_ANNOTATION_TYPES.includes(type) && (
          <FieldAnnotationBorder
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {showStroke && (
          <FieldAnnotationStroke
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {showStrokeWidth && (
          <FieldAnnotationStrokeWidth
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {/* "Bande" (STRIP): support symbol style + outward side. */}
        {BAND_ANNOTATION_TYPES.includes(type) && (
          <FieldAnnotationBand
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {/* "Terminaison" (POINT): end-support symbol instead of the dot. */}
        {TERMINATION_ANNOTATION_TYPES.includes(type) && (
          <FieldAnnotationTermination
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {/* "Ligne de déport": line drawn parallel to the main line. */}
        {showOffsetLine && (
          <FieldAnnotationOffsetLine
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        {type === "IMAGE" && (
          <>
            <FieldAnnotationImage annotation={annotation} />
            <FieldImageAnnotationDetails annotation={annotation} />
          </>
        )}
        {type === "IMAGE" && <FieldAnnotationOpacity annotation={annotation} />}
        {/* COTE / RULER: the cote settings of this annotation (and the reset
            of a ruler's dragged value cards). */}
        {(type === "COTE" || type === "RULER") && (
          <SectionAnnotationCote
            annotation={annotation}
            overrideFields={overrideFields}
          />
        )}
        <SectionAnnotationTransform annotation={annotation} />
        {/* OBJECT_3D: global opacity of the model in 3D (painted parts keep
            their own). */}
        {type === "OBJECT_3D" && (
          <FieldAnnotationObject3DOpacity annotation={annotation} />
        )}
        {/* DISC: radius + partial revolution (sector bounds). */}
        {type === "DISC" && (
          <WhiteSectionGeneric>
            <Typography variant="body2" sx={{ fontWeight: "bold", mb: 0.5 }}>
              Disque
            </Typography>
            <FieldsAnnotationDisc annotation={annotation} />
          </WhiteSectionGeneric>
        )}
        {/* LINEAR_LAYOUT: band width L (bar length) — same section as the
            template form, without the override padlock. */}
        {type === "LINEAR_LAYOUT" && (
          <WhiteSectionGeneric>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: "bold", flex: 1 }}>
                Largeur
              </Typography>
              <FieldAnnotationHeight
                annotation={annotation}
                field="width"
                label=""
                onChange={handleWidthChange}
              />
            </Box>
          </WhiteSectionGeneric>
        )}
        {type === "LINEAR_LAYOUT" && (
          <FieldAnnotationLinearLayout annotation={annotation} />
        )}
        {/* System instance (Features/systems): display mode + parameters.
            Self-hiding unless the annotation is the source of an instance. */}
        <SectionAnnotationSystem annotation={annotation} />
        {/* Calepinage (path array): repeats a template along a POLYLINE,
            chord by chord. Self-hiding on the generated elements. */}
        {type === "POLYLINE" && (
          <SectionAnnotationPathArray annotation={annotation} />
        )}
        {/* Profil — inline profiles of a POLYLINE (« Ajouter un profil »):
            invert the side / remove / hide the 2D footprint. Self-hiding
            otherwise. */}
        {type === "POLYLINE" && (
          <SectionAnnotationProfileLines annotation={annotation} />
        )}
        {!isTextual && <FieldAnnotationIsProfile annotation={annotation} />}
        {!isTextual && <FieldAnnotationIsEraser annotation={annotation} />}
        {["POLYLINE", "STRIP", "POLYGON"].includes(type) && (
          <FieldAnnotationIsExt annotation={annotation} />
        )}
        {type === "STRIP" && <FieldAnnotationIsLayer annotation={annotation} />}
        {["POLYGON", "RECTANGLE", "POLYLINE", "STRIP"].includes(type) && (
          <FieldAnnotationSubtractOnContact annotation={annotation} />
        )}
        {!isTextual && <FieldAnnotationHiddenIn3d annotation={annotation} />}
      </Box>

      <SectionAnnotationOpenings annotation={annotation} />
    </>
  );
}
