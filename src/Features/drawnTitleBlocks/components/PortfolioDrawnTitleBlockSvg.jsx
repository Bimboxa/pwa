import { useState } from "react";

import { IconButton } from "@mui/material";
import { Edit } from "@mui/icons-material";

import db from "App/db/db";

import DrawnTitleBlockSvg from "./DrawnTitleBlockSvg";
import DialogEditDrawnTitleBlockValues from "./DialogEditDrawnTitleBlockValues";

const EDIT_BUTTON_SIZE = 22;
const EDIT_BUTTON_MARGIN = 6;

// Drawn title block of a Carnet de plans page, laid over the whole page in
// place of the manifest cartouche. It stays in the page raster of the PDF
// export (unlike the manifest cartouche, redrawn as vector content).
//
// Free field values live on `portfolio.metadata.drawnTitleBlockValues`,
// shared by every page of the portfolio; the small edit button in the
// bottom-right corner of the page opens the fields dialog. The button group
// is tagged data-portfolio-header: hidden by the PDF export and by « copy
// page without cartouche ».
export default function PortfolioDrawnTitleBlockSvg({
  titleBlock,
  page,
  portfolio,
  pageDims,
  pageIndex,
  totalPages,
  scaleLabel,
}) {
  // state

  const [editing, setEditing] = useState(false);

  // helpers

  const metadata = portfolio?.metadata || {};
  const values = metadata.drawnTitleBlockValues || {};
  const bindings = {
    pageTitle: page?.title || "",
    pageNumber:
      totalPages > 0 ? `p. ${(pageIndex ?? 0) + 1} / ${totalPages}` : "",
    format: page?.format || "",
    scale: scaleLabel || "",
  };

  // handlers

  function stop(e) {
    e.stopPropagation();
  }

  async function handleSave(nextValues) {
    if (!portfolio?.id) return;
    await db.listings.update(portfolio.id, {
      metadata: {
        ...metadata,
        drawnTitleBlockValues: { ...values, ...nextValues },
      },
    });
  }

  // render

  return (
    <>
      <DrawnTitleBlockSvg
        titleBlock={titleBlock}
        pageDims={pageDims}
        values={values}
        bindings={bindings}
      />
      <g data-portfolio-header>
        <foreignObject
          x={pageDims.width - EDIT_BUTTON_SIZE - EDIT_BUTTON_MARGIN}
          y={pageDims.height - EDIT_BUTTON_SIZE - EDIT_BUTTON_MARGIN}
          width={EDIT_BUTTON_SIZE}
          height={EDIT_BUTTON_SIZE}
          style={{ overflow: "visible" }}
        >
          <IconButton
            size="small"
            title="Modifier le cartouche"
            onMouseDown={stop}
            onDoubleClick={stop}
            onClick={(e) => {
              e.stopPropagation();
              setEditing(true);
            }}
            sx={{
              width: EDIT_BUTTON_SIZE,
              height: EDIT_BUTTON_SIZE,
              color: "text.secondary",
              bgcolor: "background.paper",
              boxShadow: 1,
              "&:hover": { color: "text.primary", bgcolor: "background.paper" },
            }}
          >
            <Edit sx={{ fontSize: 13 }} />
          </IconButton>
        </foreignObject>
        <DialogEditDrawnTitleBlockValues
          open={editing}
          onClose={() => setEditing(false)}
          titleBlock={titleBlock}
          values={values}
          onSave={handleSave}
        />
      </g>
    </>
  );
}
