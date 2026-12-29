# JustSize

[調整圖片檔案大小](https://rocky59487.github.io/just-size/) · [English](https://rocky59487.github.io/just-size/en/)

照片太小無法上傳，或超過表單的檔案上限時，選一張圖片，輸入目標 KB 或 MB，選擇 JPG、PNG 或 WebP，按「調整並下載」。也可以直接拖放或貼上圖片。

- 例如把 50 KB 的證件照加大到 200 KB，或將 3 MB 的相片壓縮到 500 KB。
- 網站沒有自訂容量上限。可處理的大小取決於裝置、瀏覽器與圖片格式。1 KB 為 1,024 位元組，1 MB 為 1,024 KB。
- 同格式放大會優先保留原始影像資料，包括原本的拍攝資訊。增加檔案大小不會增加解析度。縮小檔案時，可能同時縮小像素尺寸。
- 處理靜態圖片。轉成 JPG 時，透明區域會填白。WebP 需要瀏覽器支援編碼，檔案長度為偶數位元組。
- 圖片在瀏覽器內處理。無帳號、廣告或分析追蹤。可下載整個專案，直接開啟 `index.html` 離線使用。

## English

[JustSize](https://rocky59487.github.io/just-size/en/) increases or compresses a photo to a target size in KB or MB. Choose a JPG, PNG or WebP image, enter the file size, select a format and download a copy. The site has no preset file size cap. Your browser processes the image locally.

## 開發與部署

純 HTML、CSS 和 JavaScript。GitHub Pages 從 `main` 根目錄發布，無建置步驟與外部套件。

- [繁中頁面](index.html) 與 [英文頁面](en/index.html) 共用 [介面](style.css)、[操作流程](app.js) 和 [圖片處理](image.js)。
- 同格式加大優先使用 JPEG 註解、PNG 輔助區塊或 WebP RIFF 區塊。壓縮與轉檔使用瀏覽器內建編碼器。
- [網站地圖](https://rocky59487.github.io/just-size/sitemap.xml) 包含兩個語言版本。移至其他網域時請同步更新頁面網址、分享圖網址和網站地圖。
