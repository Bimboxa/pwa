import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Provider } from "react-redux";

import { ThemeProvider } from "@mui/material";

import store from "App/store";
import theme from "Styles/theme";

import DrawnTitleBlockSvg from "../components/DrawnTitleBlockSvg";

import collectFreeTextVectorItems from "Features/portfolioEditor/utils/collectFreeTextVectorItems";
import collectSvgVectorItems from "./collectSvgVectorItems";

const TITLE_BLOCK_FREE_TEXT_SELECTOR = '[data-annotation-type="FREE_TEXT"]';

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Vector content of a drawn title block for ONE document page, in page
 * points (SVG top-left coords): the title block is rendered off screen at
 * the page size (1 svg unit = 1 pt) with the values of the page, then read
 * back from the DOM — shapes and pictures (collectSvgVectorItems) and text
 * boxes (collectFreeTextVectorItems). Works for pages that are not on screen
 * (summary pages) and with bindings only known at export time (global page
 * number).
 *
 * `referentialValues` / `spriteImage` are passed in: the hooks reading them
 * are asynchronous and would not have settled in the off-screen render.
 *
 * @returns {Promise<{shapes: Object[], freeTexts: Object[]}>}
 */
export default async function collectDrawnTitleBlockVector({
  titleBlock,
  pageDims,
  values,
  bindings,
  referentialValues,
  spriteImage,
}) {
  const empty = { shapes: [], freeTexts: [] };
  if (!titleBlock?.render || !(pageDims?.width > 0) || !(pageDims?.height > 0))
    return empty;

  const host = document.createElement("div");
  Object.assign(host.style, {
    position: "fixed",
    left: "-100000px",
    top: "0px",
    width: `${pageDims.width}px`,
    height: `${pageDims.height}px`,
    pointerEvents: "none",
  });
  document.body.appendChild(host);
  const root = createRoot(host);

  try {
    flushSync(() => {
      root.render(
        <Provider store={store}>
          <ThemeProvider theme={theme}>
            <svg
              width={pageDims.width}
              height={pageDims.height}
              viewBox={`0 0 ${pageDims.width} ${pageDims.height}`}
              style={{ display: "block" }}
            >
              <DrawnTitleBlockSvg
                titleBlock={titleBlock}
                pageDims={pageDims}
                values={values}
                bindings={bindings}
                referentialValues={referentialValues}
                spriteImage={spriteImage}
              />
            </svg>
          </ThemeProvider>
        </Provider>
      );
    });
    // layout effects + size observers of the text boxes
    await nextFrame();
    await nextFrame();

    const svgEl = host.querySelector("svg");
    if (!svgEl) return empty;
    const shapes = collectSvgVectorItems(svgEl);
    const freeTexts = await collectFreeTextVectorItems(svgEl, {
      selector: TITLE_BLOCK_FREE_TEXT_SELECTOR,
      readTextFromDom: true,
    });
    return { shapes, freeTexts };
  } catch (err) {
    console.error("[drawn title block pdf] vector collect failed", err);
    return empty;
  } finally {
    root.unmount();
    host.remove();
  }
}
