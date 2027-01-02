/**
 * Receipt image validation. The client sends a base64 data URL after
 * resizing/compressing in the browser; the server still checks the
 * declared type, the decoded size, and the file's magic bytes so a
 * renamed non-image can never be stored or served back.
 */
export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024; // 2 MB

export type ReceiptContentType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ParsedReceipt {
  contentType: ReceiptContentType;
  data: Buffer;
  size: number;
}

const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;

function magicMatches(contentType: ReceiptContentType, data: Buffer): boolean {
  if (contentType === 'image/jpeg') {
    return data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (contentType === 'image/png') {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return data.length > sig.length && sig.every((byte, i) => data[i] === byte);
  }
  // WebP: RIFF....WEBP
  return (
    data.length > 12 &&
    data.toString('ascii', 0, 4) === 'RIFF' &&
    data.toString('ascii', 8, 12) === 'WEBP'
  );
}

export type ReceiptParseResult =
  | { ok: true; receipt: ParsedReceipt }
  | { ok: false; message: string };

/** Parses + validates a receipt data URL. Never throws. */
export function parseReceiptDataUrl(value: unknown): ReceiptParseResult {
  if (typeof value !== 'string' || value.length === 0) {
    return { ok: false, message: 'Please choose a receipt photo.' };
  }
  const match = DATA_URL.exec(value.trim());
  if (!match) {
    return { ok: false, message: 'Receipt must be a JPG, PNG or WebP image.' };
  }
  const contentType = match[1] as ReceiptContentType;
  const base64 = match[2].replace(/\s/g, '');
  // Cheap size guard before decoding a huge payload.
  if (base64.length > Math.ceil((MAX_RECEIPT_BYTES * 4) / 3) + 8) {
    return { ok: false, message: 'Receipt photo is too large. Please choose one under 2 MB.' };
  }
  let data: Buffer;
  try {
    data = Buffer.from(base64, 'base64');
  } catch {
    return { ok: false, message: 'Receipt photo could not be read. Please try another image.' };
  }
  if (data.length === 0) {
    return { ok: false, message: 'Receipt photo could not be read. Please try another image.' };
  }
  if (data.length > MAX_RECEIPT_BYTES) {
    return { ok: false, message: 'Receipt photo is too large. Please choose one under 2 MB.' };
  }
  if (!magicMatches(contentType, data)) {
    return { ok: false, message: 'Receipt must be a JPG, PNG or WebP image.' };
  }
  return { ok: true, receipt: { contentType, data, size: data.length } };
}
