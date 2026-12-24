import { useState } from "react";

import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";

import db from "App/db/db";

import useAppConfig from "Features/appConfig/hooks/useAppConfig";

import getImageFromSvg from "Features/mapEditorGeneric/utils/getImageFromSvg";
import imageToPdfAsync from "Features/pdf/utils/imageToPdfAsync";
import mergePdfs from "Features/pdf/utils/mergePdfs";
import downloadBlob from "Features/files/utils/downloadBlob";
import createAnnotationsPdfReport from "Features/pdfReport/utils/createAnnotationsPdfReport";

import getTitleBlockManifest from "Features/titleBlocks/utils/getTitleBlockManifest";
import resolveTitleBlockFields from "Features/titleBlocks/utils/resolveTitleBlockFields";
import computeTitleBlockLayout from "Features/titleBlocks/utils/computeTitleBlockLayout";
import drawTitleBlockOnPdfPage, {
  embedTitleBlockLogo,
  drawPageNumOnPdfPage,
} from "Features/titleBlocks/utils/drawTitleBlockOnPdfPage";
import sanitizeWinAnsiText from "Features/titleBlocks/utils/sanitizeWinAnsiText";
import getPortfolioPageFrameConfig from "Features/portfolios/utils/getPortfolioPageFrameConfig";
import { getBaseMapRecordPrintZone } from "Features/baseMaps/utils/printZone";

import getPageDimensions from "../utils/getPageDimensions";
import getPageLayout, {
  getCartoucheRectBottomRight,
} from "../utils/getPageLayout";
import computePageFrame from "../utils/computePageFrame";
import drawPageFrameOnPdfPage from "../utils/drawPageFrameOnPdfPage";
import getPageAnnotationsWithDetails from "../utils/getPageAnnotationsWithDetails";
import resolveTitleFormat from "../utils/resolveTitleFormat";
import getPortfolioPageTitleText from "../utils/getPortfolioPageTitleText";
import resolveDetailRefFormat, {
  getDetailRefText,
} from "../utils/resolveDetailRefFormat";
import getFolioDetailRef from "../utils/getFolioDetailRef";
import getPortfolioPageScaleLabel, {
  getLargestBaseMapContainer,
} from "../utils/getPortfolioPageScaleLabel";
import useReferentials from "Features/drawnTitleBlocks/hooks/useReferentials";
import { getActiveDrawnTitleBlock } from "Features/drawnTitleBlocks/services/drawnTitleBlocksDb";
import isDrawnTitleBlockForPage from "Features/drawnTitleBlocks/utils/isDrawnTitleBlockForPage";
import collectDrawnTitleBlockVector from "Features/drawnTitleBlocks/utils/collectDrawnTitleBlockVector";
import drawSvgVectorItemsOnPdfPage, {
  createSvgImageProvider,
} from "Features/drawnTitleBlocks/utils/drawSvgVectorItemsOnPdfPage";
import collectFreeTextVectorItems, {
  FREE_TEXT_NODE_SELECTOR,
} from "../utils/collectFreeTextVectorItems";
import drawFreeTextItemsOnPdfPage, {
  createFreeTextFontProvider,
} from "../utils/drawFreeTextItemsOnPdfPage";

// Longest side of the rasterized page PNG (portfolio pages are captured
// as a whole then embedded in the PDF).
const MAX_PAGE_RASTER_SIDE_PX = 8192;

function hexToPdfRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!match) return rgb(0.2, 0.2, 0.2);
  const int = parseInt(match[1], 16);
  return rgb(
    ((int >> 16) & 255) / 255,
    ((int >> 8) & 255) / 255,
    (int & 255) / 255
  );
}

// Vector redraw of PortfolioTitleBarSvg / PortfolioDetailRefSvg from the
// page's resolved format: bold single line in the rect (12pt side padding,
// align left/center/right), optional underline.
function drawTitleBarOnPdfPage(
  page,
  { rect, text, font, color, fontSize, underline, align = "left" }
) {
  const t = sanitizeWinAnsiText(text);
  if (!t) return;
  const size = fontSize || 14;
  const pageHeight = page.getSize().height;
  const textWidth = font.widthOfTextAtSize(t, size);
  let x = rect.x + 12;
  if (align === "right") x = rect.x + rect.width - 12 - textWidth;
  else if (align === "center") x = rect.x + (rect.width - textWidth) / 2;
  const y = pageHeight - rect.y - (rect.height + size) / 2;
  const pdfColor = hexToPdfRgb(color);
  page.drawText(t, { x, y, size, font, color: pdfColor });
  if (underline) {
    page.drawLine({
      start: { x, y: y - 3 },
      end: { x: x + textWidth, y: y - 3 },
      thickness: 1,
      color: pdfColor,
    });
  }
}

// Captures the annotations overlaid on a folio page (FolioAnnotationsSvg,
// tagged data-folio-annotations) as a full-page TRANSPARENT PNG: everything
// else in the page svg (PDF image, cartouche, title bar, detail ref, texts)
// is hidden during the capture. Returns null when the page draws no
// annotation. The PNG is later stamped on the vector copy of the PDF page.
async function captureFolioAnnotationsPng(pageId, pixelRatio) {
  const svgEl = document.querySelector(
    `svg[data-portfolio-page-id="${pageId}"]`
  );
  const overlay = svgEl?.querySelector("[data-folio-annotations]");
  if (!overlay || overlay.childElementCount === 0) return null;

  // FREE_TEXT boxes are redrawn as vector text in the vector pass
  const hiddenEls = [
    ...Array.from(svgEl.children).filter((el) => el !== overlay),
    ...overlay.querySelectorAll(FREE_TEXT_NODE_SELECTOR),
  ];
  hiddenEls.forEach((el) => (el.style.visibility = "hidden"));
  const prevBackground = svgEl.style.background;
  svgEl.style.background = "transparent";
  try {
    const blob = await getImageFromSvg(svgEl, { pixelRatio });
    return blob ? await blob.arrayBuffer() : null;
  } catch (err) {
    console.error("[portfolio pdf] folio annotations capture failed", err);
    return null;
  } finally {
    svgEl.style.background = prevBackground;
    hiddenEls.forEach((el) => (el.style.visibility = ""));
  }
}

// Printed scale label ("1:50") of a plan page, same rule as the on-screen
// cartouche (largest base map container filling the page with a scaled
// print zone), "" otherwise.
async function getPageScaleLabel(page) {
  const containers = await db.portfolioBaseMapContainers
    .where("portfolioPageId")
    .equals(page.id)
    .toArray();
  const container = getLargestBaseMapContainer(containers);
  if (!container) return "";
  const record = await db.baseMaps.get(container.baseMapId);
  return getPortfolioPageScaleLabel({
    page,
    container,
    printZone: getBaseMapRecordPrintZone(record),
  });
}

export default function useDownloadPortfolioPdf() {
  const [loading, setLoading] = useState(false);
  const appConfig = useAppConfig();
  const { valuesByKey: referentialValues } = useReferentials();

  async function download({
    portfolio,
    project,
    pages,
    spriteImage,
    portfolioLogoUrl,
    hdExport,
  }) {
    if (!pages?.length) return;
    setLoading(true);

    try {
      const manifest = getTitleBlockManifest(appConfig, portfolio);
      const pageFrameConfig = getPortfolioPageFrameConfig(appConfig);
      const metadata = portfolio?.metadata || {};
      const values = resolveTitleBlockFields(manifest, metadata);
      const baseBindings = {
        "project.name": project?.name || "",
        "portfolio.name": portfolio?.name || "",
      };

      // Drawn title blocks (Features/drawnTitleBlocks): the active one of a
      // page sheet replaces the manifest cartouche, when the page has the
      // ratio of the drawn sheet. Redrawn as vector content in the vector
      // pass (it needs the global page number).
      const drawnValues = metadata.drawnTitleBlockValues || {};
      const drawnTitleBlocksBySheet = new Map();
      async function getDrawnTitleBlock(format, orientation, pageDims) {
        if (metadata.hideTitleBlock) return null;
        const key = `${format}_${orientation}`;
        if (!drawnTitleBlocksBySheet.has(key)) {
          drawnTitleBlocksBySheet.set(
            key,
            await getActiveDrawnTitleBlock({ format, orientation })
          );
        }
        const titleBlock = drawnTitleBlocksBySheet.get(key);
        return isDrawnTitleBlockForPage(titleBlock, pageDims)
          ? titleBlock
          : null;
      }

      const pagePdfs = [];
      // one entry per PDF page:
      // { type: "PLAN"|"SUMMARY"|"FOLIO", layout, pageTitle } — a FOLIO meta
      // without layout means the raw-copy fallback (nothing stamped on it)
      const pageMetas = [];

      // source PDFs of folio pages, parsed once per resource
      const sourceDocsCache = new Map(); // resourceId -> PDFDocument | null
      async function loadSourceDoc(resourceId) {
        if (!resourceId) return null;
        if (sourceDocsCache.has(resourceId))
          return sourceDocsCache.get(resourceId);
        let doc = null;
        try {
          const resource = await db.resources.get(resourceId);
          const fileRecord = resource?.fileName
            ? await db.files.get(resource.fileName)
            : null;
          if (fileRecord?.fileArrayBuffer) {
            doc = await PDFDocument.load(fileRecord.fileArrayBuffer);
          }
        } catch (err) {
          console.error("[portfolio pdf] failed to load source PDF", err);
        }
        sourceDocsCache.set(resourceId, doc);
        return doc;
      }

      for (const page of pages) {
        // folio pages embed the original PDF page (vector copy), no DOM capture
        if (page.type === "FOLIO_PAGE") {
          const srcDoc = await loadSourceDoc(page.folio?.resourceId);
          if (!srcDoc) {
            console.warn(
              `[portfolio pdf] folio page "${page.title}": source PDF missing, page skipped`
            );
            continue;
          }
          const pageIndex = Math.min(
            Math.max((page.folio?.pageNumber ?? 1) - 1, 0),
            srcDoc.getPageCount() - 1
          );
          // folio.rotation is ABSOLUTE (it replaces the page's intrinsic
          // /Rotate, same convention as renderPageToPngBlob in the app)
          const rotation = (((page.folio?.rotation ?? 0) % 360) + 360) % 360;
          const rot = rotation % 90 === 0 ? rotation : 0;
          let folioDoc;
          let folioMeta = { type: "FOLIO" }; // fallback: page kept, no cartouche
          try {
            // Normalize: embed the source page into a fresh /Rotate-0 page
            // with the rotation baked in, so the cartouche can be drawn in
            // plain page coordinates in the vector pass.
            folioDoc = await PDFDocument.create();
            const srcPage = srcDoc.getPage(pageIndex);
            // explicit CropBox: pdf-lib's default boundingBox is the MediaBox
            // with an assumed (0,0) origin, wrong on cropped/offset pages
            const crop = srcPage.getCropBox();
            const embedded = await folioDoc.embedPage(srcPage, {
              left: crop.x,
              bottom: crop.y,
              right: crop.x + crop.width,
              top: crop.y + crop.height,
            });
            const w = embedded.width;
            const h = embedded.height;
            const swap = rot === 90 || rot === 270;
            const newPage = folioDoc.addPage([swap ? h : w, swap ? w : h]);
            // pdf-lib rotate is CCW-positive, /Rotate is CW-positive
            const draw = {
              0: { x: 0, y: 0 },
              90: { x: 0, y: w, rotate: degrees(-90) },
              180: { x: w, y: h, rotate: degrees(180) },
              270: { x: h, y: 0, rotate: degrees(90) },
            }[rot];
            newPage.drawPage(embedded, draw);
            const folioDims = {
              width: newPage.getWidth(),
              height: newPage.getHeight(),
            };
            // configurable title, in the normalized folio page's own dims
            const titleFormat = resolveTitleFormat(page, {
              titleBar: null,
              pageDims: folioDims,
              pageFrame: pageFrameConfig,
            });
            // detail reference element ("Détail 3"), folio pages only
            const detailRefFormat = resolveDetailRefFormat(page, {
              pageDims: folioDims,
              pageFrame: pageFrameConfig,
            });
            const detailRefText = detailRefFormat.show
              ? getDetailRefText(detailRefFormat, await getFolioDetailRef(page))
              : null;
            folioMeta = {
              type: "FOLIO",
              pageTitle: page.title || "",
              titleFormat,
              titleText: getPortfolioPageTitleText(titleFormat, {
                portfolioName: portfolio?.name,
                pageName: page.title,
              }),
              detailRefFormat,
              detailRefText,
            };
            folioMeta.drawnTitleBlock = await getDrawnTitleBlock(
              page.format,
              page.orientation,
              folioDims
            );
            folioMeta.drawnBindings = {
              pageTitle: page.title || "",
              format: page.format || "",
              scale: "",
            };
            const cartouche = getCartoucheRectBottomRight(
              folioDims,
              manifest.height,
              pageFrameConfig
            );
            if (cartouche) {
              folioMeta.layout = {
                variant: "BOTTOM_RIGHT",
                cartouche,
                titleBar: null,
              };
            }
            // annotations of the detail baseMap, drawn on screen over the
            // PDF page: captured here (DOM), stamped in the vector pass —
            // except FREE_TEXT boxes, redrawn as vector text
            const folioSvgEl = document.querySelector(
              `svg[data-portfolio-page-id="${page.id}"]`
            );
            folioMeta.freeTexts = folioSvgEl
              ? await collectFreeTextVectorItems(folioSvgEl)
              : [];
            folioMeta.annotationsPng = await captureFolioAnnotationsPng(
              page.id,
              hdExport ? 4 : 2
            );
          } catch (err) {
            // e.g. MissingPageContentsEmbeddingError on content-less pages
            console.warn(
              "[portfolio pdf] folio embed failed, raw copy fallback",
              err
            );
            folioDoc = await PDFDocument.create();
            const [copiedPage] = await folioDoc.copyPages(srcDoc, [pageIndex]);
            if (rot) copiedPage.setRotation(degrees(rot));
            folioDoc.addPage(copiedPage);
            folioMeta = { type: "FOLIO" };
          }
          const folioBytes = await folioDoc.save();
          pagePdfs.push(new Blob([folioBytes], { type: "application/pdf" }));
          pageMetas.push(folioMeta);
          continue;
        }

        const svgEl = document.querySelector(
          `svg[data-portfolio-page-id="${page.id}"]`
        );
        if (!svgEl) continue;

        const dims = getPageDimensions(page.format, page.orientation);
        const layout = getPageLayout(
          page.format,
          page.orientation,
          0,
          manifest.height,
          pageFrameConfig
        );

        // FREE_TEXT annotations: geometry + styles read from the DOM now,
        // redrawn as vector text in the vector pass (never rasterized)
        const freeTexts = await collectFreeTextVectorItems(svgEl);

        // hide the title block (manifest or drawn) + title bar + page frame
        // (+ FREE_TEXT boxes)
        // before SVG capture: they are redrawn as vector content on the
        // pdf-lib page after merge
        const hiddenEls = [
          svgEl.querySelector("[data-portfolio-header]"),
          svgEl.querySelector("[data-portfolio-title-bar]"),
          svgEl.querySelector("[data-portfolio-frame]"),
          svgEl.querySelector("[data-drawn-title-block]"),
          ...svgEl.querySelectorAll(FREE_TEXT_NODE_SELECTOR),
        ].filter(Boolean);
        hiddenEls.forEach((el) => (el.style.visibility = "hidden"));

        // capture SVG as PNG blob
        // Always render at 2x for non-retina screens; HD doubles again to 4x
        // — capped on large sheets (A0 at 4x ≈ 13 500 px exceeds the
        // browser canvas limits).
        const pixelRatio = Math.min(
          hdExport ? 4 : 2,
          MAX_PAGE_RASTER_SIDE_PX / Math.max(dims.width, dims.height)
        );
        const blob = await getImageFromSvg(svgEl, { pixelRatio });

        hiddenEls.forEach((el) => (el.style.visibility = ""));

        const url = URL.createObjectURL(blob);

        // create single-page PDF with correct page size
        const pdf = await imageToPdfAsync({
          url,
          pageWidth: dims.width,
          pageHeight: dims.height,
        });

        URL.revokeObjectURL(url);
        pagePdfs.push(pdf);
        const titleFormat = resolveTitleFormat(page, {
          titleBar: layout.titleBar,
          pageDims: dims,
          pageFrame: pageFrameConfig,
        });
        const pageScale = await getPageScaleLabel(page);
        pageMetas.push({
          type: "PLAN",
          layout,
          pageTitle: page.title || "",
          pageScale,
          drawnTitleBlock: await getDrawnTitleBlock(
            page.format,
            page.orientation,
            dims
          ),
          drawnBindings: {
            pageTitle: page.title || "",
            format: page.format || "",
            scale: pageScale || "",
          },
          freeTexts,
          titleFormat,
          titleText: getPortfolioPageTitleText(titleFormat, {
            portfolioName: portfolio?.name,
            pageName: page.title,
          }),
        });

        // generate annotation summary pages for this plan page
        const annotationsWithDetails = await getPageAnnotationsWithDetails(
          page.id
        );
        if (annotationsWithDetails.length > 0) {
          const summaryDrawnTitleBlock = await getDrawnTitleBlock(
            "A4",
            "portrait",
            getPageDimensions("A4", "portrait")
          );
          const summaryPdf = await createAnnotationsPdfReport(
            annotationsWithDetails,
            {
              spriteImage,
              logoImage: portfolioLogoUrl
                ? { url: portfolioLogoUrl }
                : undefined,
              title: page.title || "Annotations",
              headerMargin: pageFrameConfig?.innerInset,
              titleBlock: {
                manifest,
                values,
                labelOverrides: metadata,
                bindings: {
                  ...baseBindings,
                  "page.title": page.title || "",
                },
                // drawn title block: drawn in the vector pass instead
                skipDraw: Boolean(summaryDrawnTitleBlock),
              },
            }
          );
          pagePdfs.push(summaryPdf);
          // Summary pages use A4 portrait layout (TOP_FULL)
          const summaryLayout = getPageLayout(
            "A4",
            "portrait",
            0,
            manifest.height,
            pageFrameConfig
          );
          // A summary PDF may contain multiple pages
          const summaryBytes = await summaryPdf.arrayBuffer();
          const summaryDoc = await PDFDocument.load(summaryBytes);
          const summaryPageCount = summaryDoc.getPageCount();
          for (let i = 0; i < summaryPageCount; i++) {
            pageMetas.push({
              type: "SUMMARY",
              layout: summaryLayout,
              drawnTitleBlock: summaryDrawnTitleBlock,
              drawnBindings: {
                pageTitle: page.title || "",
                format: "A4",
                scale: "",
              },
            });
          }
        }
      }

      if (pagePdfs.length === 0) return;

      // merge all pages WITHOUT footer page numbers
      const merged = await mergePdfs(pagePdfs, { addPageNumber: false });

      // vector pass: draw the title block on plan pages, stamp the global
      // page number on summary pages (their title block is already drawn)
      const mergedBytes = await merged.arrayBuffer();
      const pdfDoc = await PDFDocument.load(mergedBytes);
      const fonts = {
        regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
        bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
      };
      const logoImage = await embedTitleBlockLogo(
        pdfDoc,
        portfolioLogoUrl ||
          (typeof metadata.logo === "string" ? metadata.logo : null)
      );
      const allPages = pdfDoc.getPages();

      for (const meta of pageMetas) {
        if (!meta.annotationsPng) continue;
        try {
          meta.annotationsImage = await pdfDoc.embedPng(meta.annotationsPng);
        } catch (err) {
          console.error("[portfolio pdf] folio annotations embed failed", err);
        }
      }

      // standard fonts of the FREE_TEXT vector items (async embed, sync draw)
      const freeTextFonts = createFreeTextFontProvider(pdfDoc);
      for (const meta of pageMetas) {
        await freeTextFonts.ensure(meta.freeTexts);
      }

      // drawn title blocks: rendered off screen per page (global page
      // number), read back as vector items; pictures and fonts embedded here
      // (async), drawn below (sync)
      const svgImages = createSvgImageProvider(pdfDoc);
      for (let index = 0; index < allPages.length; index++) {
        const meta = pageMetas[index];
        if (!meta?.drawnTitleBlock) continue;
        meta.drawnVector = await collectDrawnTitleBlockVector({
          titleBlock: meta.drawnTitleBlock,
          pageDims: allPages[index].getSize(),
          values: drawnValues,
          bindings: {
            ...meta.drawnBindings,
            pageNumber: `p. ${index + 1} / ${allPages.length}`,
          },
          referentialValues,
          spriteImage,
        });
        await svgImages.ensure(meta.drawnVector.shapes);
        await freeTextFonts.ensure(meta.drawnVector.freeTexts);
      }
      const drawDrawnTitleBlock = (pdfPage, meta) => {
        drawSvgVectorItemsOnPdfPage(pdfPage, meta.drawnVector.shapes, {
          imageProvider: svgImages,
          fonts,
        });
        drawFreeTextItemsOnPdfPage(
          pdfPage,
          meta.drawnVector.freeTexts,
          freeTextFonts
        );
      };

      allPages.forEach((pdfPage, index) => {
        const meta = pageMetas[index];
        if (!meta) return;

        const pageNum = `p. ${index + 1} / ${allPages.length}`;

        // double page border frame, on every page except folios (their
        // source PDFs already carry their own frame); the portfolio can
        // hide it (metadata.hidePageFrame), margins stay unchanged
        if (meta.type !== "FOLIO" && !metadata.hidePageFrame) {
          drawPageFrameOnPdfPage(
            pdfPage,
            computePageFrame(pdfPage.getSize(), pageFrameConfig)
          );
        }

        if (meta.type === "PLAN" || meta.type === "FOLIO") {
          // FOLIO: annotations overlay, full page (captured at the on-screen
          // page dims = the normalized page dims), under title + cartouche
          if (meta.annotationsImage) {
            const { width, height } = pdfPage.getSize();
            pdfPage.drawImage(meta.annotationsImage, {
              x: 0,
              y: 0,
              width,
              height,
            });
          }
          // FREE_TEXT annotations as vector text, over the page content and
          // under title + cartouche
          drawFreeTextItemsOnPdfPage(pdfPage, meta.freeTexts, freeTextFonts);
          if (meta.titleFormat?.show && meta.titleText) {
            drawTitleBarOnPdfPage(pdfPage, {
              rect: meta.titleFormat.rect,
              text: meta.titleText,
              font: fonts.bold,
              color: meta.titleFormat.color,
              fontSize: meta.titleFormat.fontSize,
              underline: meta.titleFormat.underline,
            });
          }
          if (meta.detailRefFormat?.show && meta.detailRefText) {
            drawTitleBarOnPdfPage(pdfPage, {
              rect: meta.detailRefFormat.rect,
              text: meta.detailRefText,
              font: fonts.bold,
              color: meta.detailRefFormat.color,
              fontSize: meta.detailRefFormat.fontSize,
              underline: false,
              align: meta.detailRefFormat.align,
            });
          }
          // drawn title block, over the whole page, in place of the
          // manifest cartouche
          if (meta.drawnVector) {
            drawDrawnTitleBlock(pdfPage, meta);
            return;
          }
          if (!meta.layout) return; // FOLIO fallback: no cartouche
          // cartouche hidden on the portfolio (metadata.hideTitleBlock)
          if (metadata.hideTitleBlock) return;
          const layoutData = computeTitleBlockLayout(
            manifest,
            meta.layout.cartouche,
            {
              variant: meta.layout.variant,
              values,
              bindings: {
                ...baseBindings,
                "page.title": meta.pageTitle,
                "page.scale": meta.pageScale || "",
                pageNum,
              },
              labelOverrides: metadata,
            }
          );
          drawTitleBlockOnPdfPage(pdfPage, {
            layoutData,
            style: manifest.style,
            fonts,
            logoImage,
          });
          return;
        }

        // SUMMARY with a drawn title block: drawn whole, page number included
        if (meta.drawnVector) {
          drawDrawnTitleBlock(pdfPage, meta);
          return;
        }
        // SUMMARY: only stamp the global page number in the title block cell
        // (the cartouche itself was drawn with skipPageNum at generation)
        const layoutData = computeTitleBlockLayout(
          manifest,
          meta.layout.cartouche,
          { variant: meta.layout.variant }
        );
        drawPageNumOnPdfPage(pdfPage, {
          layoutData,
          style: manifest.style,
          fonts,
          text: pageNum,
        });
      });

      const finalBytes = await pdfDoc.save();
      const finalBlob = new Blob([finalBytes], { type: "application/pdf" });

      const filename = `${portfolio?.name || "portfolio"}.pdf`;
      downloadBlob(finalBlob, filename);
    } finally {
      setLoading(false);
    }
  }

  return { download, loading };
}
