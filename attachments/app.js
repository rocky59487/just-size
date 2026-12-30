"use strict";

const $ = id => document.getElementById(id);
const form = $("tool");
const en = document.documentElement.lang === "en";
const t = (zh, english) => en ? english : zh;
const labels = {pdf: "PDF", jpeg: "JPG", png: "PNG", webp: "WebP"};
const items = [];
let ready = false;
let archiveUrl;

function size(bytes) {
  const mb = bytes >= 1000000;
  if (bytes < 1000) return bytes + " B";
  return +(bytes / (mb ? 1000000 : 1000)).toFixed(2) + (mb ? " MB" : " KB");
}

function notice(text = "", error = false) {
  $("message").textContent = text;
  $("message").classList.toggle("error", error);
}

function busy(active) {
  form.inert = active;
  form.setAttribute("aria-busy", String(active));
}

function release() {
  ready = false;
  if (archiveUrl) URL.revokeObjectURL(archiveUrl);
  archiveUrl = null;
  for (const item of items) {
    if (item.url) URL.revokeObjectURL(item.url);
    item.url = null;
    item.output = item.file;
  }
  notice();
}

function uniqueName(file, format) {
  const suffix = file.name.match(/\.(pdf|jpe?g|png|webp)$/i)?.[1];
  const ext = suffix?.toLowerCase().replace("jpg", "jpeg") === format ? suffix : labels[format].toLowerCase();
  const stem = file.name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "file";
  let name = stem + "." + ext;
  for (let n = 2; items.some(i => i.name.toLowerCase() === name.toLowerCase()); n++) {
    name = stem + " (" + n + ")." + ext;
  }
  return name;
}

function row(item) {
  const li = $("row").content.firstElementChild.cloneNode(true);
  const {file, format, output, name} = item;
  const type = li.querySelector(".type");
  type.classList.add(format);
  type.textContent = labels[format];
  const filename = li.querySelector(".name");
  filename.textContent = filename.title = name;
  const sizes = li.querySelector(".sizes");
  sizes.textContent = size(file.size);
  if (ready) {
    sizes.textContent += output === file ? t("（保留原檔）", " (original)") : " → " + size(output.size);
    const link = li.querySelector(".one");
    link.hidden = items.length === 1;
    link.href = item.url;
    link.download = name;
    link.title = t("下載 ", "Download ") + name;
    link.setAttribute("aria-label", link.title);
  }
  const remove = li.querySelector(".remove");
  remove.setAttribute("aria-label", t("移除 ", "Remove ") + name);
  remove.onclick = () => {
    release();
    items.splice(items.indexOf(item), 1);
    render();
    $("pick").focus({preventScroll: true});
  };
  return li;
}

function render() {
  const count = items.length;
  $("empty").hidden = !!count;
  $("drop").classList.toggle("compact", !!count);
  $("selection").hidden = $("add").hidden = !count;
  $("count").textContent = count + t(" 個檔案", count === 1 ? " file" : " files");
  $("total").textContent = count ? t("共 ", "Total ") + size(combined(items)) : "";
  $("files").replaceChildren(...items.map(row));
  $("shrink").toggleAttribute("hidden", ready);
  $("download").hidden = !ready;
  $("action").textContent = !ready ? t("壓縮附件", "Compress files") :
    count > 1 ? t("全部下載 (.zip)", "Download all (.zip)") : t("下載檔案", "Download file");
}

async function addFiles(list) {
  if (form.inert || !list.length) return;
  const files = Array.from(list);
  $("file").value = "";
  busy(true);
  release();
  const invalid = [];
  try {
    for (const file of files) {
      try {
        const format = await attachmentType(file);
        items.push({file, output: file, format, name: uniqueName(file, format)});
      } catch {
        invalid.push(file.name);
      }
    }
    render();
    if (invalid.length) {
      notice(t("未加入不支援的檔案「", "Unsupported file “") + invalid[0] +
        t("」，請選擇 PDF、JPG、PNG 或 WebP。", "”. Choose PDF, JPG, PNG or WebP."), true);
    }
  } finally {
    busy(false);
  }
}

$("pick").onclick = () => $("file").click();
$("file").onchange = event => addFiles(event.target.files);
$("reset").onclick = () => {
  release();
  items.length = 0;
  render();
  $("pick").focus();
};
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
  addFiles(event.dataTransfer.files);
});
form.addEventListener("input", event => {
  if (event.target === $("file")) return;
  if (ready) {
    release();
    render();
  }
  notice();
});

async function downloadAll() {
  if (items.length > 1 && !archiveUrl) {
    $("action").textContent = t("打包中…", "Packing…");
    archiveUrl = URL.createObjectURL(await archive(items));
  }
  const link = document.createElement("a");
  link.download = archiveUrl ? "JustSize.zip" : items[0].name;
  link.href = archiveUrl || items[0].url;
  document.body.append(link);
  link.click();
  link.remove();
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (form.inert) return;
  if (!items.length) return $("file").click();
  const amount = $("amount").value.normalize("NFKC").trim().replace(",", ".");
  const limit = Math.floor(Number(amount) * (form.elements.unit.value === "MB" ? 1000000 : 1000));
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(amount) || !Number.isSafeInteger(limit) || limit < 1) {
    notice(t("請輸入大於 0 的容量。", "Enter a size greater than zero."), true);
    $("amount").focus();
    return;
  }
  busy(true);
  try {
    if (ready) return await downloadAll();
    notice();
    const original = combined(items);
    // Reserve the stored ZIP directory when compression is needed.
    const zipOverhead = items.length > 1 && original > limit
      ? 22 + items.reduce((n, i) => n + 76 + 2 * new TextEncoder().encode(i.name).length, 0) : 0;
    await fitAttachments(items, Math.max(1, limit - zipOverhead), name => {
      $("action").textContent = t("壓縮中…", "Compressing…");
      notice(t("處理中　", "Processing ") + name);
    });
    const total = combined(items);
    if (total > limit) {
      release();
      notice(t("檔案無法壓到指定大小，請提高上限或移除部分檔案。加密或已簽署的 PDF 會保留原檔。",
        "These files cannot fit. Raise the limit or remove some files. Encrypted or signed PDFs stay unchanged."), true);
      return;
    }
    for (const item of items) item.url = URL.createObjectURL(item.output);
    ready = true;
    notice(total === original ? t("已符合上限，保留全部原檔。", "Already within the limit. All originals kept.") :
      t("已符合上限　", "Within limit　") + size(original) + " → " + size(total));
  } catch {
    if (!ready) release();
    notice(ready ? t("無法打包，請逐一下載。", "Could not create a ZIP. Download the files individually.") :
      t("無法完成壓縮，請重新整理後再試一次。", "Unable to finish. Reload the page and try again."), true);
  } finally {
    busy(false);
    render();
    $("save").focus({preventScroll: true});
    $("save").scrollIntoView({block: "nearest"});
  }
});
