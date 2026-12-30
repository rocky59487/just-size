"use strict";

// Use the file signature so a renamed file never gets the wrong output format.
async function identify(file) {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const tag = String.fromCharCode(...head);
  if (tag.startsWith("\xff\xd8\xff")) return "jpeg";
  if (tag.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (tag.startsWith("RIFF") && tag.slice(8, 12) === "WEBP") return "webp";
  throw new Error("format");
}

function uint32(value, littleEndian = false) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, littleEndian);
  return bytes;
}

// Keep padding inside valid image segments. Reuse full blocks across large files.
function blocks(length, blockSize, minimum, make) {
  const parts = [];
  if (length >= blockSize + minimum) {
    let count = Math.floor((length - minimum) / blockSize);
    length -= count * blockSize;
    let block = make(blockSize);
    while (count) {
      if (count % 2) parts.push(block);
      count = Math.floor(count / 2);
      if (count) block = new Blob([block, block]);
    }
  }
  if (length > blockSize) {
    parts.push(make(length - minimum));
    length = minimum;
  }
  if (length) parts.push(make(length));
  return parts;
}

function jpegComment(length) {
  const size = length - 2;
  return new Blob([new Uint8Array([0xff, 0xfe, size >> 8, size & 255]), new Uint8Array(length - 4)]);
}

const crcTable = Uint32Array.from({length: 256}, (_, byte) => {
  let n = byte;
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});

function pngChunk(length) {
  const data = new Uint8Array(length - 8);
  data.set([0x70, 0x61, 0x44, 0x64]); // paDd, private ancillary chunk
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return new Blob([uint32(length - 12), data, uint32(~crc)]);
}

function pad(image, format, target) {
  const type = "image/" + format;
  const extra = target - image.size;
  if (!extra) return image.slice(0, image.size, type);
  if (format === "jpeg") {
    // JPEG permits FF fill bytes before a marker, even for a gap under 4 bytes.
    const parts = extra < 4 ? [new Uint8Array(extra).fill(255)] : blocks(extra, 65536, 4, jpegComment);
    return new Blob([image.slice(0, -2), ...parts, image.slice(-2)], {type});
  }
  if (format === "png") {
    const parts = blocks(extra, 1048576, 12, pngChunk);
    return new Blob([image.slice(0, -12), ...parts, image.slice(-12)], {type});
  }
  const parts = blocks(extra - 8, 1048576, 0, size => new Blob([new Uint8Array(size)]));
  return new Blob(["RIFF", uint32(target - 8, true), image.slice(8), "JUNK",
    uint32(extra - 8, true), ...parts], {type});
}

async function canReuse(file, format, target) {
  if (file.size === target) return true;
  if (file.size > target) return false;
  const tail = new Uint8Array(await file.slice(-12).arrayBuffer());
  const end = String.fromCharCode(...tail);
  if (format === "jpeg") return end.endsWith("\xff\xd9");
  if (format === "png") return target - file.size >= 12 && end.slice(4, 8) === "IEND";
  const header = new DataView(await file.slice(0, 8).arrayBuffer());
  return target - file.size >= 8 && header.getUint32(4, true) + 8 === file.size;
}

function encode(canvas, format, quality) {
  const type = "image/" + format;
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) reject(new Error("memory"));
      else if (blob.type !== type) reject(new Error("encoder"));
      else resolve(blob);
    }, type, quality);
  });
}

async function compress(image, format, target) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", {alpha: format !== "jpeg"});
  if (!ctx) throw new Error("memory");
  const budget = target - {jpeg: 0, png: 12, webp: 8}[format];
  let width = image.naturalWidth || image.width;
  let height = image.naturalHeight || image.height;
  try {
    while (width && height) {
      canvas.width = width;
      canvas.height = height;
      if (format === "jpeg") {
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, width, height);
      }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, width, height);
      let blob = await encode(canvas, format, 0.9);
      if (format !== "png") {
        let low = 50, high = 100;
        if (blob.size > budget) {
          high = 89;
          blob = await encode(canvas, format, low / 100);
        } else {
          low = 90;
          const best = await encode(canvas, format, 1);
          if (best.size <= budget) return {blob: best, width, height};
          high = 99;
        }
        if (blob.size <= budget) {
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            const trial = await encode(canvas, format, mid / 100);
            if (trial.size <= budget) {
              low = mid;
              blob = trial;
            } else high = mid - 1;
          }
        }
      }
      if (blob.size <= budget || blob.size === target) return {blob, width, height};
      if (budget <= 0 || (width === 1 && height === 1)) break;
      const scale = Math.min(0.95, Math.sqrt(budget / blob.size) * 0.96);
      width = Math.max(1, Math.floor(width * scale));
      height = Math.max(1, Math.floor(height * scale));
    }
    throw new Error("small");
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function resizeFile(source, format, target) {
  if (format === "webp" && target > 0xfffffffe) throw new Error("riff");
  const {file, image} = source;
  const keep = source.format === format && await canReuse(file, format, target);
  const result = keep
    ? {blob: file, width: image.naturalWidth, height: image.naturalHeight}
    : await compress(image, format, target);
  result.blob = pad(result.blob, format, target);
  if (result.blob.size !== target) throw new Error("memory");
  return result;
}
