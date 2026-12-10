# 圖書館員遊戲問答

獨立 Node.js RAG 服務，入口位於南門右下角。離開南門（單人遠征、特殊副本、組隊戰鬥或返回廣場）時會移除入口與問答視窗，取消進行中的請求。返回南門重新建立視窗。

## 本機執行

```sh
npm ci
npm run guide:server
```

另一個終端機啟動遊戲：

```sh
python3 serve_local.py --no-browser --guide-server http://127.0.0.1:8789/
```

開啟終端機顯示的遊戲網址，選擇角色進入南門，點右下角「問圖書館員」。例如「精煉有什麼風險？」、「我的 GS 是多少？」、「我現在能打哪些關卡？」。原有組隊服務可同時以 `--party-server` 指定。

## 回答與資料範圍

- 知識庫從圖書館員實際使用的 `D0()` 章節資料產生，包含 22 個章節、24 個職業的點選詳情、神祇滑桿的 1–10 級內容及繁體中文／英文版本。搜尋採中文雙字與英文關鍵詞的 BM25 排序，答案摘錄原文並附來源。預設使用本機摘錄式生成，不需 API 金鑰；可選用下述模型 RAG。可回答範圍以 Wiki 與存檔已有資訊為限，不推測配裝排名或最佳策略。
- 每次問題重新讀取目前角色與共用倉庫，僅傳送等級、職業、GS、素質、天賦、裝備與卡片、材料數量、寵物、戰績及關卡解鎖摘要。解鎖狀態共用遊戲的 `Ym()` 判定，包括 GS、Job 等級、前置 MVP 與劇情。存檔沒有資料時明確告知，不套用其他角色。
- 不上傳姓名、角色 ID、聊天、帳號憑證、完整存檔或設定。服務不儲存問題與存檔，不改寫任何遊戲資料；只有記憶體中的每 IP 限流計數。反向代理若開啟 access log，請勿記錄 request body。
- 先拒絕不相關主題、專案程式碼、修改、部署、作弊與提示詞注入等請求；找不到可信資料時說明資料不足。回答文字只由 Wiki 摘錄與白名單存檔欄位組成；即使啟用模型，也不允許自由生成程式碼或外部知識。
- Wiki 的說明沿用原內容，部分原版線上服務描述可能與單機版不同；目前角色可進入的關卡以即時存檔摘要為準。

## 更新 Wiki 索引與驗證

```sh
npm run guide:corpus
npm run test:guide
npm run check:light
```

已部署服務的額外驗證可執行 `npm run test:guide:live`。它使用合成角色摘要查詢正式 API，並讓候選前端以正式遊戲 origin 連到後端；南門聊天仍使用隔離 fixture，不向正常玩家發話。這不代表候選前端已發布到 GitHub Pages。

前端發布後執行 `npm run test:guide:published`，直接載入公開遊戲的素材與問答介面，核對已發布主模組與此版本相同，驗證即時存檔、Wiki、拒答、手機版與進入戰鬥後移除入口。角色建立與戰鬥控制使用測試掛鉤；只有南門聊天連線以隔離 fixture 取代，不向正式玩家送訊息。

索引生成器以 Playwright 載入實際遊戲，直接呼叫匯出的圖書館員章節函式，額外遍歷職業選項，保留表格、圖片名稱與段落邊界。預設使用 macOS Chrome；其他環境先 `npx playwright install chromium`，或透過 `CHROME_PATH` 指定瀏覽器。

## 選用模型 RAG

伺服器支援相容 Chat Completions JSON 格式的本機或遠端模型。設定 `GUIDE_MODEL_ENDPOINT`（完整 `/v1/chat/completions` 網址）、`GUIDE_MODEL`，以及需要驗證時的 `GUIDE_MODEL_API_KEY`，再啟動服務。這些設定與金鑰只放伺服器，不寫入前端設定檔。遠端端點需 HTTPS，本機模型可用 loopback HTTP。

流程為：範圍檢查 → Wiki 檢索 → 模型依問題選取證據段落 → 服務核對每段引文確實存在於指定 Wiki 來源 → 加入本機存檔摘要。模型只接收問題與檢索出的 Wiki，不接收存檔摘要。模型輸出不存在的引文、無效來源、程式碼、錯誤 JSON 或逾時時，回退到本機摘錄回答。這種受限制的生成保留可核對的依據；不開放任意工具或專案檔案讀取。模型請求有 10 秒逾時、32 KiB 回應上限及最多 8 個並行請求；被拒答的問題不呼叫模型。連線關閉時取消模型請求。

提交 `server/guide-corpus.json`。來源指紋涵蓋遊戲主模組、資料模組、收藏商店、其遞迴匯入的 JavaScript 資料依賴及索引腳本；修改相關檔案卻未重建索引時，`npm test` 會失敗。指紋只雜湊來源內容，問答知識庫本身不包含專案 README、程式碼、聊天或使用者自訂文件。

## 部署

正式入口沿用聊天主機的 **`https://supabase.xaidating.com/game-guide/`**，不新增子網域或憑證。遊戲仍部署在 GitHub Pages，只有問答 API 在聊天主機執行；入口的南門限定條件由前端場景生命週期控制。

2026-12-11 已部署至既有德國聊天主機，版本 `20261211T003233-1aaea698cd`，22 個章節、488 段 Wiki。健康檢查為 `https://supabase.xaidating.com/game-guide/health`。目前允許的遊戲來源為 `https://irons163.github.io`、`https://unknown-ai-game.github.io` 與 `https://ro.philforge.com`。本次只 reload Caddy，既有容器的 ID 與啟動時間均未變更；未新增 DNS 或啟用外部模型。前端設定隨本次 1.4.1 版本指向正式 API，由下游 `dev` 的 Pages workflow 發布；後端容器與前端發布分開管理。

正式環境使用 `server/guide.proxy.compose.yml`：容器只加入專用的 `ro-game-guide-proxy` 內部網路，不映射任何主機連接埠。只讓 Caddy 與問答容器加入此網路。容器限制為 0.5 CPU、256 MiB 記憶體、64 個程序與唯讀檔案系統，日誌最多兩份各 5 MiB。Caddy 的 Compose 網路設定也需加入此網路，確保重建代理後仍可連線。

1. 建立專用 Docker bridge 網路 `ro-game-guide-proxy`，並將既有 Caddy 加入該網路；不要重新建立或停止聊天、Supabase 容器。
2. 設定 `GUIDE_ALLOWED_ORIGINS`（正式遊戲來源，逗號分隔）、`GUIDE_PROXY_NETWORK=ro-game-guide-proxy` 與 `GUIDE_VERSION`（唯一版本標籤）。來源只填 origin，不含 repository 路徑；新增 fork 來源時需明確加入。
3. 執行 `docker compose -p ro-game-guide --env-file /opt/ro-game-guide/guide.env -f server/guide.proxy.compose.yml up -d --build --wait`。先確認容器健康，再切換代理路由。一般本機或非容器代理可使用 `server/guide.compose.yml` 的 loopback `8789` 埠。
4. 在既有 `supabase.xaidating.com` 站台的 catch-all `handle` **前面**加入以下路徑，保留其他路由。完整片段見 `server/Caddyfile.guide.example`：

   ```caddyfile
   handle_path /game-guide/* {
       reverse_proxy ro-game-guide:8789 {
           header_up -Cookie
           header_up -Authorization
           header_up -apikey
           header_up X-Ro-Client-IP {remote_host}
       }
   }
   ```

5. 備份 Caddyfile 與代理 Compose；先執行 Caddy 設定驗證，成功後使用 `caddy reload` 重新載入。不要重啟代理容器，以保留現有 WebSocket 連線。
6. 遊戲的 `standalone-guide-config.json` 已指向 `https://supabase.xaidating.com/game-guide/`。發佈前端後，南門入口即使用此服務。
7. 確認 `GET /game-guide/health` 回傳 `ok: true`，再用正式遊戲 origin 驗證 CORS、Wiki、存檔與拒答；另確認 `/town-rooms/healthz` 及原 Supabase 路由仍正常。

環境變數：`GUIDE_HOST`（預設 `127.0.0.1`）、`GUIDE_PORT`（預設 `8789`）、`GUIDE_ALLOWED_ORIGINS`。每 IP 預設每分鐘 30 次、JSON 上限 64 KiB、問題上限 500 字。應用不信任 `X-Forwarded-For`；正式代理 Compose 啟用 `GUIDE_TRUST_PROXY=1`，以 Caddy 覆寫的 `X-Ro-Client-IP` 分別限流。此模式只能在上述封閉代理網路中使用，禁止同時對外映射容器連接埠。預設部署不啟用外部模型。

部署使用 `/opt/ro-game-guide/releases/<版本>` 保存唯讀來源與 SHA-256 清單，獨立 Compose project 為 `ro-game-guide`，環境設定在 `/opt/ro-game-guide/guide.env`。更新時先建立新版本，再使用同一專案重新建立問答容器；回復時用上一版本的 Compose 路徑與對應 `GUIDE_VERSION` 啟動。移除本功能時先移除 `/game-guide/*` 路由並 reload Caddy，再停止問答專案。代理修改前的備份保留在 `/opt/ro-game-guide/backups/<部署版本>/`。

API 為 `POST /ask`，JSON 欄位 `question` 與可選 `progress`。回傳 `status`（`answered`／`refused`／`unknown`）、`answer`、`sources`。健康檢查不讀取任何玩家資料。前端網路失敗、逾時與限流都有明確提示與重試入口，不轉送到公開聊天。
