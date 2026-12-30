# JustSize

[調整圖片檔案大小](https://rocky59487.github.io/just-size/) · [English](https://rocky59487.github.io/just-size/en/)

照片太小無法上傳，或超過表單的檔案上限時，選一張圖片，輸入目標 KB 或 MB，選擇 JPG、PNG 或 WebP，按「調整並下載」。也可以直接拖放或貼上圖片。

- 例如把 50 KB 的證件照加大到 200 KB，或將 3 MB 的相片壓縮到 500 KB。
- 網站沒有自訂容量上限。可處理的大小取決於裝置、瀏覽器與圖片格式。1 KB 為 1,024 位元組，1 MB 為 1,024 KB。
- 同格式放大會優先保留原始影像資料，包括原本的拍攝資訊。增加檔案大小不會增加解析度。縮小檔案時，可能同時縮小像素尺寸。
- 處理靜態圖片。轉成 JPG 時，透明區域會填白。WebP 需要瀏覽器支援編碼，檔案長度為偶數位元組。
- 圖片在瀏覽器內處理。無帳號、廣告或分析追蹤。可下載整個專案，直接開啟 `index.html` 離線使用。

## [附件總容量壓縮](https://rocky59487.github.io/just-size/attachments/)

一次選取 PDF、JPG、PNG 或 WebP，輸入所有附件合計可用的容量。也可單獨選一份 PDF，壓到指定大小以內。完成後可分開下載，或打包成 ZIP 再解壓使用。

- 附件頁採用 1 MB = 1,000,000 位元組，1 KB = 1,000 位元組，讓十進位上限的表單也能使用。上限以個別檔案合計為準。
- 符合上限時保留原檔。超出時優先縮小大檔，照片可能降低解析度。請用靜態圖片。
- PDF 優先保留文字和版面，重新壓縮支援的內嵌影像。加密、已簽署或不支援的文件會保留原檔。若合計仍超過上限，工具會提示調整。
- 兩項工具都在裝置上運作，圖片與 PDF 不會傳回網站。

## English

[JustSize](https://rocky59487.github.io/just-size/en/) increases or compresses a photo to a target size in KB or MB. Choose a JPG, PNG or WebP image, enter the file size, select a format and download a copy. The site has no preset file size cap. Your browser processes the image locally.

[Compress attachments](https://rocky59487.github.io/just-size/en/attachments/) fits multiple PDFs and photos under one combined limit. Save individual files or download a ZIP. Targets use decimal KB and MB on the attachments page.

## 開發與部署

純 HTML、CSS 和 JavaScript。GitHub Pages 從 `main` 根目錄發布，無建置步驟，所有執行檔案都由本站提供。

- [繁中頁面](index.html) 與 [英文頁面](en/index.html) 共用 [介面](style.css)、[操作流程](app.js) 和 [圖片處理](image.js)。
- 同格式加大優先使用 JPEG 註解、PNG 輔助區塊或 WebP RIFF 區塊。壓縮與轉檔使用瀏覽器內建編碼器。
- [附件頁面](attachments/index.html) 使用 [附件處理](attachments/compress.js)。以原廠發行檔自託管 [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib) 和 [fflate 0.8.4](https://github.com/101arrowz/fflate)，依需求載入。授權見 [pdf-lib](vendor/pdf-lib.LICENSE.txt) 和 [fflate](vendor/fflate.LICENSE.txt)。
- [網站地圖](https://rocky59487.github.io/just-size/sitemap.xml) 包含兩個工具的繁中和英文版本。移至其他網域時請同步更新頁面網址、分享圖網址和網站地圖。
