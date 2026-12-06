# 開架

個人用歐標鋁型材立體設計工具。給 Harry（香港）畫開放骨架、層板與物料清單。單位為毫米，介面為繁體中文（香港）。

這是獨立原作，與任何零件商城、報價或下單流程無關。畫面與操作都不是對既有產品的複製。

## 線上使用

無需安裝 Node。以瀏覽器開啟：

**https://ltlliho.github.io/kaijia/**

（GitHub Pages。若連結尚未生效，到倉庫 Settings → Pages → Build and deployment，Source 選 GitHub Actions。）

## 本機執行

需要 Node.js 18 或更新版本。

```bash
npm install
npm run dev
```

瀏覽器開啟終端機顯示的位址（預設 `http://localhost:5173`）。

```bash
npm run build      # 正式建置
npm run preview    # 預覽建置結果
npm run typecheck  # TypeScript 檢查
```

設計會自動寫入瀏覽器 `localStorage`，亦可用頂列匯出／匯入 JSON。物料清單可匯出 CSV。

## 能做什麼

- 立體視窗：左鍵環視、中鍵或右鍵平移、滾輪縮放；重設視角、顯示全部
- 專案名稱、復原／重做
- 歐標 2020／3030／4040 方形 T 槽，本色／黑／白（外觀選項）
- 單支型材（L）、矩形框架（F）、箱體骨架（B）
- 連續繪製、斜角型材（角度吸附）
- 內置角槽（吸附接點）、層板（可繞柱缺口）、量度
- 多選、編輯長度與層板、即時物料清單
- 瀏覽器儲存與 JSON 檔

「載入範例」會生成一組 1250 × 1800 × 400 mm 的開放鋁櫃骨架（六支 1760 mm 立柱、層板、內置角槽），方便對照立體模型與物料清單。

快捷鍵：V 選擇、L 單支、F 框架、B 箱體、E 連續、A 斜角、N 角槽、P 層板、M 量度；Ctrl＋Z 復原、Ctrl＋Shift＋Z 重做、Ctrl＋D 複製、Delete 刪除、Esc 取消。

## 刻意未做

- 角切割：工具列有佔位，尚未實作
- 型材配件、門扇、抽屜：標為稍後
- 帳戶、報價、下單、結構或防傾倒計算
- 不提供亦不虛構淘寶貨號；清單「Taobao Link」欄為「店內選款／規格待核對」

本工具為幾何設計輔助，並非結構、承重或防傾倒之認證計算。

## 技術

Vite · React · TypeScript · Three.js（@react-three/fiber、drei）· Zustand
