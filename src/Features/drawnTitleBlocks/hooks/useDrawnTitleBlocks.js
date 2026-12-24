import { useLiveQuery } from "dexie-react-hooks";

import {
  getActiveDrawnTitleBlock,
  getDrawnTitleBlock,
  listDrawnTitleBlocks,
} from "../services/drawnTitleBlocksDb";
import isDrawnTitleBlockForPage from "../utils/isDrawnTitleBlockForPage";

// Rows of the Configuration page (undefined while pending).
export default function useDrawnTitleBlocks() {
  return useLiveQuery(() => listDrawnTitleBlocks(), []);
}

// One row by id (null when unknown, undefined while pending).
export function useDrawnTitleBlock(id) {
  return useLiveQuery(() => getDrawnTitleBlock(id), [id]);
}

// The drawn title block to print on a sheet: the active one of this format +
// orientation, with its `render` content — null when there is none (the
// manifest title block then applies), or when `pageDims` (pt) is given and
// does not have the ratio of the drawn sheet (square capture frame…).
export function useActiveDrawnTitleBlock({ format, orientation, pageDims }) {
  const titleBlock = useLiveQuery(
    () => getActiveDrawnTitleBlock({ format, orientation }),
    [format, orientation]
  );
  if (!titleBlock) return null;
  const imageSize = titleBlock.render?.imageSize;
  if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return null;
  if (pageDims && !isDrawnTitleBlockForPage(titleBlock, pageDims)) return null;
  return titleBlock;
}
