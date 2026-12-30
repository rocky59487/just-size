"use strict";

const vendor = new URL("../vendor/", document.currentScript.src);
async function library(global, filename) {
  if (!window[global]) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL(filename, vendor).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error("library"));
      document.head.append(script);
    });
  }
  if (!window[global]) throw new Error("library");
  return window[global];
}

async function attachmentType(file) {
  const first = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (String.fromCharCode(...first).startsWith("%PDF-")) return "pdf";
  return identify(file);
}

async function shrinkPhoto(file, format, limit) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const {blob} = await compress(image, format, limit);
    return blob.size < file.size ? blob : file;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

// Only replace standalone, 8-bit RGB or grayscale images. Keep masks, text,
// page geometry, color-managed content and unsupported streams intact.
function scanInfo(stream, pdf) {
  const get = key => stream.dict.lookup(pdf.PDFName.of(key));
  const color = String(get("ColorSpace"));
  if (String(get("Subtype")) !== "/Image" || String(get("BitsPerComponent")) !== "8" ||
      !["/DeviceRGB", "/DeviceGray"].includes(color) ||
      ["Mask", "SMask", "ImageMask", "Decode", "Alternates"].some(get)) return;
  const parms = get("DecodeParms");
  if (parms && (!(parms instanceof pdf.PDFDict) ||
      Number(parms.lookup(pdf.PDFName.of("Predictor")) || 1) !== 1)) return;
  const filter = get("Filter");
  const filters = filter instanceof pdf.PDFArray ? filter.asArray().map(String) : filter ? [String(filter)] : [];
  const ascii = filters[0] === "/ASCII85Decode";
  if (ascii) filters.shift();
  if (filters.length > 1 || (filters.length && !["/FlateDecode", "/DCTDecode"].includes(filters[0]))) return;
  return {stream, ascii, jpeg: filters[0] === "/DCTDecode", gray: color === "/DeviceGray",
    width: Number(get("Width")), height: Number(get("Height")), size: stream.getContentsSize()};
}

async function scanBitmap(scan, pdf) {
  const {stream, width, height, gray} = scan;
  if (scan.jpeg) {
    let data = stream.getContents();
    if (scan.ascii) {
      const wrapper = stream.dict.context.stream(data, {Filter: "ASCII85Decode"});
      data = pdf.decodePDFRawStream(wrapper).decode();
    }
    return createImageBitmap(new Blob([data], {type: "image/jpeg"}), {imageOrientation: "none"});
  }
  const samples = pdf.decodePDFRawStream(stream).decode();
  if (samples.length !== width * height * (gray ? 1 : 3)) return;
  const pixels = new ImageData(width, height);
  for (let i = 0, k = 0; i < samples.length; i += gray ? 1 : 3) {
    pixels.data[k++] = samples[i];
    pixels.data[k++] = samples[gray ? i : i + 1];
    pixels.data[k++] = samples[gray ? i : i + 2];
    pixels.data[k++] = 255;
  }
  return createImageBitmap(pixels);
}

async function replaceScan(doc, scan, limit, pdf) {
  const bitmap = await scanBitmap(scan, pdf);
  if (!bitmap) return 0;
  try {
    if (bitmap.width !== scan.width || bitmap.height !== scan.height) return 0;
    const {blob, width, height} = await compress(bitmap, "jpeg", limit);
    if (blob.size >= scan.size) return 0;
    const dict = scan.stream.dict.clone();
    const name = pdf.PDFName.of;
    dict.set(name("Width"), pdf.PDFNumber.of(width));
    dict.set(name("Height"), pdf.PDFNumber.of(height));
    dict.set(name("Filter"), name("DCTDecode"));
    dict.set(name("ColorSpace"), name("DeviceRGB"));
    dict.delete(name("DecodeParms"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    doc.context.assign(scan.ref, pdf.PDFRawStream.of(dict, bytes));
    return scan.size - bytes.length;
  } finally {
    bitmap.close();
  }
}

async function shrinkPdf(file, limit) {
  const pdf = await library("PDFLib", "pdf-lib-1.17.1.min.js");
  const name = pdf.PDFName.of;
  const doc = await pdf.PDFDocument.load(await file.arrayBuffer(), {updateMetadata: false});
  const objects = doc.context.enumerateIndirectObjects();
  const masks = new Set();
  for (const [, obj] of objects) {
    if (obj instanceof pdf.PDFInvalidObject) return file;
    if (obj instanceof pdf.PDFDict && (obj.has(name("ByteRange")) ||
        String(obj.get(name("Type"))) === "/Sig")) return file;
    if (obj instanceof pdf.PDFRawStream) {
      masks.add(obj.dict.get(name("SMask")));
      masks.add(obj.dict.get(name("Mask")));
    }
  }
  const scans = [];
  for (const [ref, obj] of objects) {
    if (!(obj instanceof pdf.PDFRawStream) || masks.has(ref)) continue;
    const scan = scanInfo(obj, pdf);
    if (scan) {
      scans.push({...scan, ref});
    } else if (!obj.dict.has(name("Filter")) && !obj.dict.has(name("Subtype")) && obj.getContentsSize()) {
      const packed = doc.context.flateStream(obj.getContents());
      if (packed.getContentsSize() + 32 >= obj.getContentsSize()) continue;
      const dict = obj.dict.clone();
      dict.set(name("Filter"), name("FlateDecode"));
      doc.context.assign(ref, pdf.PDFRawStream.of(dict, packed.getContents()));
    }
  }
  const save = async () => new Blob([await doc.save({updateFieldAppearances: false, addDefaultPage: false})],
    {type: "application/pdf"});
  const lossless = await save();
  let best = lossless.size < file.size ? lossless : file;
  if (best.size <= limit || !scans.length) return best;
  let size = lossless.size;
  let available = scans.reduce((sum, scan) => sum + scan.size, 0);
  for (const scan of scans.sort((a, b) => b.size - a.size)) {
    if (size <= limit) break;
    const share = Math.floor(scan.size * (1 - (size - limit + 128) / available));
    // Avoid destroying a page just to compensate for non-image PDF content.
    const budget = Math.max(share, Math.min(8192, Math.ceil(scan.size / 8)));
    available -= scan.size;
    try {
      size -= await replaceScan(doc, scan, budget, pdf);
    } catch {
      // A decoder may not support this stream. Keep its original object.
    }
  }
  if (size < lossless.size) {
    const packed = await save();
    if (packed.size < best.size) best = packed;
  }
  return best;
}

function combined(items) {
  return items.reduce((sum, item) => sum + item.output.size, 0);
}

async function fitAttachments(items, limit, progress) {
  for (const item of items) item.output = item.file;
  let total = combined(items);
  if (total <= limit) return;
  // Redistribute headroom after each file. Retry from originals only when
  // protected or incompressible files leave less room than their share.
  let flexible = [...items].sort((a, b) => b.file.size - a.file.size);
  while (total > limit && flexible.length) {
    const before = total;
    let remaining = combined(flexible);
    const next = [];
    for (const item of flexible) {
      if (total <= limit) return;
      const {file, format, output} = item;
      const excess = total - limit;
      const cut = excess <= output.size * 0.3 ? excess : Math.ceil(excess * output.size / remaining);
      const target = Math.max(1, output.size - cut);
      remaining -= output.size;
      progress(file.name);
      try {
        const candidate = format === "pdf" ? await shrinkPdf(file, target) : await shrinkPhoto(file, format, target);
        if (candidate.size < output.size) {
          item.output = candidate;
          total -= output.size - candidate.size;
          if (candidate.size <= target) next.push(item);
        }
      } catch (error) {
        if (error.message === "library") throw error;
        // Preserve encrypted documents and files this browser cannot encode.
      }
    }
    if (total === before || next.length === flexible.length) break;
    flexible = next;
  }
}

async function archive(items) {
  const {zipSync} = await library("fflate", "fflate-0.8.4.min.js");
  const files = Object.create(null);
  for (const {name, output} of items) files[name] = new Uint8Array(await output.arrayBuffer());
  return new Blob([zipSync(files, {level: 0})], {type: "application/zip"});
}
