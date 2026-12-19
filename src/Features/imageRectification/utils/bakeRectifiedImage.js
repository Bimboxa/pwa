// Warp a photo through a rectification (computeImageRectification): per-pixel
// inverse mapping with bilinear sampling, on a white background. Browser-only
// (canvas). Returns { file, width, height } — a JPEG File — or null.

const MAX_SRC_DIM_PX = 4096;
const JPEG_QUALITY = 0.9;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = url;
  });
}

export default async function bakeRectifiedImage({
  imageUrl,
  rectification,
  fileName = "image.jpg",
}) {
  if (!imageUrl || !rectification?.Hinv) return null;
  const { Hinv, width: outW, height: outH } = rectification;

  // source pixels (downscaled when huge)
  const img = await loadImage(imageUrl);
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) return null;
  const srcScale = Math.min(1, MAX_SRC_DIM_PX / Math.max(natW, natH));
  const W0 = Math.max(2, Math.round(natW * srcScale));
  const H0 = Math.max(2, Math.round(natH * srcScale));
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = W0;
  srcCanvas.height = H0;
  const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
  srcCtx.drawImage(img, 0, 0, W0, H0);
  const src = srcCtx.getImageData(0, 0, W0, H0).data;

  const out = new ImageData(outW, outH);
  const dst = out.data;
  dst.fill(255);
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = Hinv;
  // side of the horizon the photo lies on
  const wSign = Math.sign(h6 * (outW / 2) + h7 * (outH / 2) + h8) || 1;
  for (let row = 0; row < outH; row++) {
    const y = row + 0.5;
    for (let col = 0; col < outW; col++) {
      const x = col + 0.5;
      const w = h6 * x + h7 * y + h8;
      if (w * wSign < 1e-12) continue;
      // image px (natural size) -> source canvas px
      const sx = ((h0 * x + h1 * y + h2) / w) * srcScale - 0.5;
      const sy = ((h3 * x + h4 * y + h5) / w) * srcScale - 0.5;
      if (sx < -0.5 || sy < -0.5 || sx > W0 - 0.5 || sy > H0 - 0.5) continue;
      const cx = Math.min(Math.max(sx, 0), W0 - 1.001);
      const cy = Math.min(Math.max(sy, 0), H0 - 1.001);
      const x0 = Math.floor(cx);
      const y0 = Math.floor(cy);
      const fx = cx - x0;
      const fy = cy - y0;
      const i00 = 4 * (y0 * W0 + x0);
      const i10 = i00 + 4;
      const i01 = i00 + 4 * W0;
      const i11 = i01 + 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const o = 4 * (row * outW + col);
      dst[o] =
        src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
      dst[o + 1] =
        src[i00 + 1] * w00 +
        src[i10 + 1] * w10 +
        src[i01 + 1] * w01 +
        src[i11 + 1] * w11;
      dst[o + 2] =
        src[i00 + 2] * w00 +
        src[i10 + 2] * w10 +
        src[i01 + 2] * w01 +
        src[i11 + 2] * w11;
    }
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  outCanvas.getContext("2d").putImageData(out, 0, 0);
  const blob = await new Promise((resolve) =>
    outCanvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
  );
  if (!blob) return null;

  return {
    file: new File([blob], fileName, { type: "image/jpeg" }),
    width: outW,
    height: outH,
  };
}
