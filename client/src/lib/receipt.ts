/**
 * Receipt photo preparation in the browser: validates the picked
 * file, resizes it to max ~1200px on the long edge and re-encodes
 * as JPEG so uploads stay small (free MongoDB space) and fast.
 */
export const RECEIPT_ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_EDGE = 1200;
const TARGET_BYTES = 900 * 1024; // aim well under the 2 MB server cap
const MAX_PICK_BYTES = 15 * 1024 * 1024; // reject huge originals early

export interface PreparedReceipt {
  dataUrl: string;
  sizeKb: number;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be opened. Please try another photo.')); };
    img.src = url;
  });
}

/** Resizes/compresses a picked receipt photo to a JPEG data URL. */
export async function prepareReceipt(file: File): Promise<PreparedReceipt> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Receipt must be a JPG, PNG or WebP image.');
  }
  if (file.size > MAX_PICK_BYTES) {
    throw new Error('That photo is very large. Please choose one under 15 MB.');
  }
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('That image could not be prepared. Please try another photo.');
  // White base so transparent PNGs do not turn black as JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.82;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Step quality down until comfortably under the target size.
  while (dataUrl.length > TARGET_BYTES * 1.37 && quality > 0.45) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  const approxBytes = Math.round((dataUrl.length * 3) / 4);
  return { dataUrl, sizeKb: Math.max(1, Math.round(approxBytes / 1024)) };
}
