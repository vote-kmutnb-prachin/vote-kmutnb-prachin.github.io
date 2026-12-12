// Checks that an uploaded photo really is a JPEG / PNG / WebP of sane size, and strips
// metadata (EXIF incl. GPS, XMP, comments, text chunks) without re-encoding the pixels.
// Throws an Error with a Thai message when the file can't be used.
// Runs in Node and in Deno (Supabase Edge Functions): Buffer comes from node:buffer in both.
import { Buffer } from "node:buffer";

const MAX_BYTES = 3 * 1024 * 1024;
const MIN_SIDE = 64;
const MAX_SIDE = 2400;

export function cleanPhoto(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32) throw new Error("ไฟล์ว่างหรือเสีย");
  if (buf.length > MAX_BYTES) throw new Error("ไฟล์ใหญ่เกิน 3 MB");
  let r;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) r = jpeg(buf);
  else if (buf.subarray(0, 8).equals(PNG_SIG)) r = png(buf);
  else if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") r = webp(buf);
  else throw new Error("ต้องเป็นไฟล์ JPG, PNG หรือ WebP");
  const { width: w, height: h } = r;
  if (!(w >= MIN_SIDE && h >= MIN_SIDE)) throw new Error(`รูปเล็กเกินไป (${w}×${h})`);
  if (w > MAX_SIDE || h > MAX_SIDE) throw new Error(`รูปใหญ่เกินไป (${w}×${h})`);
  return r;
}

/* JPEG: keep APP0 (JFIF), quant/huffman tables, SOF, SOS + scan data. Drop APP1–APP15 and COM. */
function jpeg(buf) {
  const parts = [buf.subarray(0, 2)];
  let i = 2, width = 0, height = 0;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error("ไฟล์ JPG เสีย");
    const m = buf[i + 1];
    if (m === 0xff) { i++; continue; }                       // fill byte
    if (m === 0xd9) { parts.push(buf.subarray(i, i + 2)); break; }
    if (m >= 0xd0 && m <= 0xd7) { parts.push(buf.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > buf.length) throw new Error("ไฟล์ JPG เสีย");
    const len = buf.readUInt16BE(i + 2);
    const end = i + 2 + len;
    if (len < 2 || end > buf.length) throw new Error("ไฟล์ JPG เสีย");
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(m)) {
      height = buf.readUInt16BE(i + 5); width = buf.readUInt16BE(i + 7);
    }
    if (m === 0xda) { parts.push(buf.subarray(i)); break; }   // start of scan: rest is image data
    const drop = (m >= 0xe1 && m <= 0xef) || m === 0xfe;
    if (!drop) parts.push(buf.subarray(i, end));
    i = end;
  }
  if (!width) throw new Error("ไฟล์ JPG เสีย (ไม่พบขนาดรูป)");
  return { bytes: Buffer.concat(parts), ext: "jpg", width, height };
}

/* PNG: keep everything except text / EXIF / time chunks. */
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);
function png(buf) {
  const parts = [PNG_SIG];
  let i = 8, width = 0, height = 0, ended = false;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    const end = i + 12 + len;
    if (end > buf.length) throw new Error("ไฟล์ PNG เสีย");
    if (type === "IHDR") { width = buf.readUInt32BE(i + 8); height = buf.readUInt32BE(i + 12); }
    if (!PNG_DROP.has(type)) parts.push(buf.subarray(i, end));
    i = end;
    if (type === "IEND") { ended = true; break; }
  }
  if (!width || !ended) throw new Error("ไฟล์ PNG เสีย");
  return { bytes: Buffer.concat(parts), ext: "png", width, height };
}

/* WebP: drop EXIF / XMP chunks and clear their flags in VP8X. */
function webp(buf) {
  const chunks = [];
  let i = 12, width = 0, height = 0, vp8x = -1;
  while (i + 8 <= buf.length) {
    const type = buf.toString("latin1", i, i + 4);
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len & 1);
    if (i + 8 + len > buf.length) throw new Error("ไฟล์ WebP เสีย");
    const data = buf.subarray(i + 8, i + 8 + len);
    if (type === "VP8X" && len >= 10) { width = 1 + data.readUIntLE(4, 3); height = 1 + data.readUIntLE(7, 3); }
    else if (type === "VP8 " && !width && len >= 10) { width = data.readUInt16LE(6) & 0x3fff; height = data.readUInt16LE(8) & 0x3fff; }
    else if (type === "VP8L" && !width && len >= 5) {
      const b = data.readUInt32LE(1); width = (b & 0x3fff) + 1; height = ((b >> 14) & 0x3fff) + 1;
    }
    if (type !== "EXIF" && type !== "XMP ") {
      if (type === "VP8X") vp8x = chunks.length;
      chunks.push(Buffer.from(buf.subarray(i, Math.min(end, buf.length))));
    }
    i = end;
  }
  if (!width) throw new Error("ไฟล์ WebP เสีย");
  if (vp8x >= 0) chunks[vp8x][8] &= ~0x0c; // clear EXIF (0x08) and XMP (0x04) flags
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "latin1"); head.writeUInt32LE(body.length + 4, 4); head.write("WEBP", 8, "latin1");
  return { bytes: Buffer.concat([head, body]), ext: "webp", width, height };
}
