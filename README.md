# 倒車入格

由上往下看的停車益智小遊戲：單指撥桿控制前進、後退與轉向，把車子完整停進格子裡，對齊、停穩就算過關。撞太重或逾時會失敗。每關大約半分鐘到一分鐘。

- 公開示範：https://yuanmi-dev.github.io/daoche-ruge/
- 儲存庫：https://github.com/Yuanmi-dev/daoche-ruge
- 這是 GitHub Pages 示範站。公開頁面署名為玩咖 WANT CAR，聯絡信箱 hanfourhuang@gmail.com。

不是 穩當路試（側視物理路試），也不是任何汽車品牌的授權遊戲。車上沒有廠徽或文字標章。

## 怎麼玩

畫面下方有虛擬撥桿：上為前進、下為後退，左右轉彎。電腦可用方向鍵或 W／A／S／D。開始前有倒數。停進格子且車頭對齊、車速夠低即過關；依時間給 1～3 顆星。進度存在瀏覽器 `localStorage`（鍵名 `daocheRuge.v1`）。右上可開關聲音。失敗後可立刻再試，沒有關卡中廣告。

目前 12 關：直線倒入、對準中線、兩車之間、更窄一格、靠左停車、路邊並排、並排更緊、柱子旁邊、偏左加柱、窄口終段、微斜格子、地下室終考。

`screenshots/promo.png` 與其他截圖皆為 Playwright 實機畫面，不是繪製重繪。

## 架構

- `index.html`：繁中介面、全螢幕版面、撥桿、選單與靜音按鈕。
- `game.js`：關卡、自行車模型、碰撞、存檔、音效、廣告呼叫點與自動檢查介面 `window.__DAOCHE__`。

廣告採 Google Ad Placement API 預留寫法，預設 `CFG.ADS_ENABLED` 為關閉，沒有 publisher id。沒有廣告時遊戲照常進行。關卡進行中不會插廣告。

## 檢查

瀏覽器主控台：

- `__DAOCHE__.beatAll({ driver: "skilled" })`：應 12／12 過關且皆為 3 星
- `__DAOCHE__.beatAll({ driver: "full" })`、`neverBrake`、`tap`：應全部失敗
- `__DAOCHE__.beatLevel(id)`、`__DAOCHE__.traceLevel(id, seconds)`

本機預覽：`python3 -m http.server 8770`，打開 `http://localhost:8770/`。

## 部署

把本資料夾提交到 `main`。GitHub Pages 由此分支根目錄發布。一般 `git push`，不要 force push。

## 無限模式與每日挑戰

破完第 12 關後解鎖「無限模式」與「每日挑戰」；未解鎖時兩張卡片是灰色，並寫明解鎖條件。第 12 關過關後，結算畫面的主要按鈕是「挑戰無限模式」。

- 無限模式：一格一格往下停，停好會自動換下一格。第 n 格的難度 d = min(1, n/14)：格子寬 3.2→2.35、起點偏移變大、格子變斜、兩側出現停放的車或入口柱子，後面會出現路邊並排停車，每格時限 45→30 秒。成績是停好的格數，最佳紀錄存在本機。
- 每日挑戰：規則同無限模式，但格子由台北日期（Asia/Taipei）產生，同一天所有人的格子都一樣。記錄今天最佳與連續玩的天數（存在本機）。
- 失敗後按「馬上再停」立刻重來。
- 舊存檔（`daocheRuge.v1`）照常讀取，原本已破完 12 關的玩家直接解鎖兩個模式。
- 測試：`__DAOCHE__.startEndless()`、`startDaily()`、`beatRun(kind, {driver, seed, date, cap})`、`dailyHash(date)`、`setToday(d)`。
