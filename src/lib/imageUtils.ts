export interface CompressedImageResult {
  dataUrl: string;
  base64: string;
  mimeType: string;
}

/**
 * Compresses a browser image File or Blob via Canvas so mobile photos
 * stay fast for vision recognition and lightweight for IndexedDB storage.
 */
export async function compressImageFile(
  file: Blob,
  maxDimension = 960,
  quality = 0.82
): Promise<CompressedImageResult> {
  const objectUrl = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    try {
      img = await loadImage(objectUrl);
    } catch {
      const dataUrl = await readBlobAsDataUrl(file);
      img = await loadImage(dataUrl);
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const { width, height } = calculateFitDimensions(img.width, img.height, maxDimension);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("无法创建图像压缩画布。");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const mimeType = "image/jpeg";
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const base64 = dataUrl.split(",")[1] || "";

  return { dataUrl, base64, mimeType };
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("无法读取所选图片文件。"));
    reader.readAsDataURL(blob);
  });
}

export function compressVideoFrame(
  video: HTMLVideoElement,
  maxDimension = 960,
  quality = 0.84
): CompressedImageResult {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;

  // Crop centered square from camera frame for crisp vinyl sleeve framing
  const side = Math.min(vw, vh);
  const sx = Math.floor((vw - side) / 2);
  const sy = Math.floor((vh - side) / 2);
  const targetSize = Math.min(side, maxDimension);

  const canvas = document.createElement("canvas");
  canvas.width = targetSize;
  canvas.height = targetSize;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("无法捕获相机画面。");
  }

  ctx.drawImage(video, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const mimeType = "image/jpeg";
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const base64 = dataUrl.split(",")[1] || "";

  return { dataUrl, base64, mimeType };
}

/**
 * Crops and resizes a user-captured photo to a square 800x800 WebP data URL
 * for lightweight local fallback storage when no exact official scan is found.
 */
export async function convertDataUrlToSquareWebp(
  srcDataUrl: string,
  targetSize = 800,
  quality = 0.84
): Promise<string> {
  if (!srcDataUrl) return "";
  const img = await loadImage(srcDataUrl);
  const sw = img.naturalWidth || img.width || targetSize;
  const sh = img.naturalHeight || img.height || targetSize;
  const side = Math.min(sw, sh);
  const sx = Math.floor((sw - side) / 2);
  const sy = Math.floor((sh - side) / 2);

  const canvas = document.createElement("canvas");
  canvas.width = targetSize;
  canvas.height = targetSize;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return srcDataUrl;
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const webpUrl = canvas.toDataURL("image/webp", quality);
  if (webpUrl.startsWith("data:image/webp")) {
    return webpUrl;
  }
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Rotates an image data URL by multiples of 90 degrees (-90 or 90)
 * and re-encodes as JPEG for cover recognition and WebP conversion.
 */
export async function rotateImageDataUrl(
  srcDataUrl: string,
  deltaDegrees: 90 | -90,
  quality = 0.86
): Promise<CompressedImageResult> {
  const img = await loadImage(srcDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement("canvas");
  canvas.width = h;
  canvas.height = w;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("无法创建图像旋转画布。");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((deltaDegrees * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);

  const mimeType = "image/jpeg";
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const base64 = dataUrl.split(",")[1] || "";
  return { dataUrl, base64, mimeType };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片读取失败，请尝试其他图片格式。"));
    img.src = src;
  });
}

function calculateFitDimensions(
  srcWidth: number,
  srcHeight: number,
  maxDimension: number
): { width: number; height: number } {
  if (srcWidth <= maxDimension && srcHeight <= maxDimension) {
    return { width: srcWidth, height: srcHeight };
  }
  if (srcWidth >= srcHeight) {
    const ratio = maxDimension / srcWidth;
    return { width: maxDimension, height: Math.round(srcHeight * ratio) };
  }
  const ratio = maxDimension / srcHeight;
  return { width: Math.round(srcWidth * ratio), height: maxDimension };
}
