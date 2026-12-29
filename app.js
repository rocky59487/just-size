"use strict";

const $ = id => document.getElementById(id);
const form = $("tool");
const input = $("file");
const amount = $("amount");
const action = $("action");
const initialAction = action.textContent;
const en = document.documentElement.lang === "en";
const t = (zh, english) => en ? english : zh;
const names = {jpeg: "JPG", png: "PNG", webp: "WebP"};
const errors = {
  format: t("請選擇 JPG、PNG 或 WebP 圖片。", "Choose a JPG, PNG or WebP image."),
  image: t("無法開啟這張圖片，請換一個檔案。", "This image could not be opened. Choose another file."),
  count: t("請一次選擇一張圖片。", "Choose one image at a time."),
  amount: t("請輸入有效的檔案大小，例如 200 KB。", "Enter a valid file size, such as 200 KB."),
  small: t("目標太小，請提高檔案大小。", "This target is too small. Enter a larger size."),
  riff: t("WebP 格式需小於 4,096 MB，請降低大小或改用 JPG、PNG。", "WebP must be under 4,096 MB. Reduce the size or choose JPG or PNG."),
  encoder: t("這個瀏覽器無法輸出 WebP，請改用 JPG 或 PNG。", "This browser cannot export WebP. Choose JPG or PNG."),
  memory: t("裝置無法處理這個大小，請調低目標或換一張圖片。", "Your device could not process this size. Try a smaller target or another image.")
};

let source;
let result;
let manualFormat = false;
let manualAmount = false;

function message(text = "", error = false) {
  $("message").classList.toggle("error", error);
  $("message").textContent = text;
}

function resetResult() {
  if (result) URL.revokeObjectURL(result.url);
  result = null;
  action.textContent = initialAction;
  message();
}

function clearImage() {
  resetResult();
  if (source) URL.revokeObjectURL(source.image.src);
  source = null;
  $("preview").removeAttribute("src");
  $("filename").textContent = $("info").textContent = "";
  $("chosen").hidden = $("clear").hidden = true;
  $("empty").hidden = false;
  input.value = "";
}

function busy(value) {
  form.setAttribute("aria-busy", String(value));
  form.inert = value;
}

function sizeLabel(size) {
  if (size < 1024) return size + " B";
  const mb = size >= 1048576;
  return +(size / (mb ? 1048576 : 1024)).toFixed(2) + (mb ? " MB" : " KB");
}

async function choose(files) {
  if (form.inert || !files.length) return;
  const file = files[0];
  const multiple = files.length > 1;
  clearImage();
  if (multiple) return message(errors.count, true);
  busy(true);
  const image = new Image();
  try {
    const format = await identify(file);
    image.src = URL.createObjectURL(file);
    await image.decode();
    source = {file, image, format};
    if (!manualFormat) form.elements.format.value = format;
    $("preview").src = image.src;
    $("filename").textContent = file.name;
    $("info").textContent = [sizeLabel(file.size), image.naturalWidth + " × " + image.naturalHeight + " px", names[format]].join("　·　");
    $("empty").hidden = true;
    $("chosen").hidden = $("clear").hidden = false;
  } catch (error) {
    if (image.src) URL.revokeObjectURL(image.src);
    message(errors[error.message] || errors.image, true);
  } finally {
    busy(false);
  }
}

$("pick").onclick = () => input.click();
$("clear").onclick = () => {
  clearImage();
  $("pick").focus();
};
input.onchange = () => choose(input.files);
document.addEventListener("dragover", event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  $("drop").classList.add("over");
});
document.addEventListener("dragleave", event => {
  if (!event.relatedTarget) $("drop").classList.remove("over");
});
document.addEventListener("drop", event => {
  event.preventDefault();
  $("drop").classList.remove("over");
  choose(event.dataTransfer.files);
});
document.addEventListener("paste", event => {
  if (event.clipboardData.files.length) {
    event.preventDefault();
    choose(event.clipboardData.files);
  }
});

form.addEventListener("input", event => {
  if (event.target === input) return;
  if (event.target === amount) manualAmount = true;
  if (event.target.name === "format") manualFormat = true;
  if (event.target.name === "unit" && !manualAmount) {
    amount.value = event.target.value === "MB" ? "1" : "200";
  }
  resetResult();
});

function download() {
  const link = document.createElement("a");
  link.href = result.url;
  link.download = result.name;
  document.body.append(link);
  link.click();
  link.remove();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (form.inert) return;
  if (!source) return input.click();
  if (result) return download();
  const format = form.elements.format.value;
  const unit = form.elements.unit.value;
  const value = amount.value.normalize("NFKC").trim().replace(",", ".");
  const target = Math.floor(Number(value) * (unit === "KB" ? 1024 : 1048576));
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isSafeInteger(target) || target < 1) {
    message(errors.amount, true);
    amount.focus();
    amount.select();
    return;
  }

  busy(true);
  message();
  action.textContent = t("處理中…", "Processing…");
  try {
    // RIFF stores complete pairs of bytes. Round down to stay within the target.
    const bytes = format === "webp" ? target - target % 2 : target;
    const {blob, width, height} = await resizeFile(source, format, bytes);
    const stem = source.file.name.replace(/\.[^.]+$/, "") || "image";
    const name = stem + "-" + Number(value) + unit + "." + names[format].toLowerCase();
    result = {url: URL.createObjectURL(blob), name};
    action.textContent = t("再次下載", "Download again");
    const details = [names[format], sizeLabel(blob.size), width + " × " + height + " px"];
    message(t("已完成　", "Ready　") + details.join("　·　"));
    download();
  } catch (error) {
    action.textContent = initialAction;
    message(errors[error.message] || errors.memory, true);
  } finally {
    busy(false);
    $("save").focus({preventScroll: true});
    $("message").scrollIntoView({block: "nearest"});
  }
});
