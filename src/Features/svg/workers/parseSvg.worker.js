import prepareSvg from "../utils/prepareSvg.js";

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ drawing: prepareSvg(data) });
  } catch (error) {
    self.postMessage({ error: error.message || "Impossible de lire ce SVG." });
  }
};
