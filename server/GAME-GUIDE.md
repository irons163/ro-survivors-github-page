# 圖書館員遊戲問答

獨立 Node.js RAG 服務，入口位於南門右下角。離開南門（單人遠征、特殊副本、組隊戰鬥或返回廣場）時會移除入口與問答視窗，取消進行中的請求。返回南門重新建立視窗。

## 本機執行

```sh
npm ci
GUIDE_MODEL_ENDPOINT=https://api.openai.com/v1/chat/completions \
GUIDE_MODEL=gpt-6-luna GUIDE_MODEL_REASONING_EFFORT=none \
GUIDE_MODEL_API_KEY_FILE=/path/to/dedicated-model-key npm run guide:server
```

另一個終端機啟動遊戲：

```sh
python3 serve_local.py --no-browser --guide-server http://127.0.0.1:8789/
```

開啟終端機顯示的遊戲網址，選擇角色進入南門，點右下角「問圖書館員」。例如「精煉有什麼風險？」、「我的 GS 是多少？」、「我現在能打哪些關卡？」。原有組隊服務可同時以 `--party-server` 指定。

## 回答與資料範圍

- 知識庫從圖書館員實際使用的 `D0()` 章節資料產生，包含 22 個章節、24 個職業的點選詳情、神祇滑桿的 1–10 級內容及繁體中文／英文版本。搜尋採中文雙字與英文關鍵詞的 BM25 排序，再由使用者指定的 `gpt-6-luna` 根據 Wiki 與去識別化存檔摘要整理、比較與解釋，逐段附來源。模型不得補充來源之外的機制或虛構最佳配裝。
- 每次問題重新讀取目前角色與共用倉庫，僅傳送等級、職業、GS、素質、天賦、裝備與卡片、材料數量、寵物、戰績及關卡解鎖摘要。解鎖狀態共用遊戲的 `Ym()` 判定，包括 GS、Job 等級、前置 MVP 與劇情。存檔沒有資料時明確告知，不套用其他角色。
- 不上傳姓名、角色 ID、聊天、帳號憑證、完整存檔或設定。服務不儲存問題與存檔，不改寫任何遊戲資料；只有記憶體中的每 IP 限流計數。反向代理若開啟 access log，請勿記錄 request body。
- 先拒絕不相關主題、專案程式碼、修改、部署、作弊與提示詞注入等請求。模型整理答案後，伺服器核對引用確實存在，再用獨立的模型請求逐項檢查事實、條件、數值與問題範圍；審核未通過就拒答或表示資料不足。這些檢查降低模型誤答風險，但不保證模型永遠不犯錯。
- Wiki 的說明沿用原內容，部分原版線上服務描述可能與單機版不同；目前角色可進入的關卡以即時存檔摘要為準。

## 更新 Wiki 索引與驗證

```sh
npm run guide:corpus
npm run test:guide
npm run check:light
```

已部署服務的額外驗證可執行 `npm run test:guide:live`。它使用合成角色摘要查詢正式 API，並讓候選前端以正式遊戲 origin 連到後端；南門聊天仍使用隔離 fixture，不向正常玩家發話。這不代表候選前端已發布到 GitHub Pages。

前端發布後執行 `npm run test:guide:published`，直接載入公開遊戲的素材與問答介面，核對已發布主模組與此版本相同，驗證即時存檔、Wiki、拒答、手機版與進入戰鬥後移除入口。角色建立與戰鬥控制使用測試掛鉤；只有南門聊天連線以隔離 fixture 取代，不向正式玩家送訊息。

公開素材冷啟動下載過慢時，可明確設定 `RO_GUIDE_CACHE_ASSETS=1`。測試先逐位元組核對公開與本機素材清單，才使用同版本本機素材快取；頁面 HTML、程式模組、問答設定與正式 AI API 仍由公開服務載入。報告會標示 `assetSource=verified-local-cache`，此模式驗證 RAG 介面與生命週期，不宣稱測得 CDN 冷啟動效能。

索引生成器以 Playwright 載入實際遊戲，直接呼叫匯出的圖書館員章節函式，額外遍歷職業選項，保留表格、圖片名稱與段落邊界。預設使用 macOS Chrome；其他環境先 `npx playwright install chromium`，或透過 `CHROME_PATH` 指定瀏覽器。

## 真正的模型 RAG

使用者指定 **`gpt-6-luna`**，透過 OpenAI Chat Completions API (`https://api.openai.com/v1/chat/completions`) 呼叫；`GUIDE_MODEL_REASONING_EFFORT=none` 控制延遲，兩次請求均使用嚴格 JSON Schema 與 `store:false`。部署前必須有這個遊戲專用的 API key，不沿用其他服務憑證。金鑰不寫入程式、前端、映像檔或對話。

流程為：伺服器範圍檢查 → Wiki 檢索與存檔白名單清理 → 模型根據證據生成簡明答案 → 本機驗證引文與來源 → 第二次獨立模型請求驗證語意與範圍 → 回傳答案與引用。兩次模型請求都沒有工具、網頁、專案檔案或其他玩家資料的存取權。模型會收到目前角色的必要進度摘要，以便比較 Wiki 條件與實際進度；不包含姓名、角色 ID、完整存檔、聊天或登入憑證。

每題最多 4 段、每次生成上限 1800 tokens、審核上限 500 tokens；整個模型流程共用 18 秒逾時，每次回應最多 32 KiB。每個服務最多同時處理 4 題，預設每程序每日（UTC）最多 200 題模型查詢，透過 `GUIDE_DAILY_MODEL_LIMIT` 調整；程序重啟會重置記憶體計數，此上限不取代供應商帳號的預算設定。被明確伺服器規則拒答、或明確缺少題目所需存檔欄位的問題不呼叫模型。找不到證據時只呼叫受限的範圍分類（只輸出布林值），以區分不相關問題與遊戲內未知資料，不生成沒有依據的事實。

模型錯誤、API 額度不足、無效 JSON、虛構引文或逾時回傳 503，不會偷偷改成摘錄回答。已被模型判定不相關時，固定回覆拒答；事實審核未通過則表示資料不足。前端有重試入口，離開南門會取消兩次模型請求。

啟動預設要求真正模型；缺少設定會拒絕啟動。只有明確設定 `GUIDE_REQUIRE_MODEL=0` 才可在本機啟動純檢索模式，健康檢查會標記 `generation.mode=retrieval`。`generation.mode=ai` 只表示模型已設定；必須再執行真實問答並確認 `generation=ai`、`model=gpt-6-luna`、`verified=true`，才能證明實際呼叫成功。健康檢查的 `verifiedAnswers` 與 `lastVerifiedAt` 記錄通過審核的回答次數與時間，不記錄玩家問題。

專用 key 存放在主機 `/opt/ro-game-guide/secrets/model-api-key`，擁有者 UID 1000、權限 0400 或 0600。正式 Compose 以唯讀 volume 掛載到 `/run/secrets/guide-model-key`，伺服器啟動時檢查檔案權限與是否為空。也可用 `GUIDE_MODEL_KEY_PATH` 指定其他專用檔案。將下列非機密設定寫入 `/opt/ro-game-guide/guide.env`，憑證準備完成後再建立新版本：

在 Mac 終端機執行 `python3 scripts/install-guide-model-key.py` 可隱藏輸入專用 key，透過 SSH stdin 直接寫入上述主機檔案並設定 UID／權限。程式不把 key 放進命令參數、歷史、輸出或本機暫存檔，也不覆寫既有金鑰；此步驟不會啟用或重啟任何服務。完成後仍需真實模型驗收才能部署。

```dotenv
GUIDE_MODEL_ENDPOINT=https://api.openai.com/v1/chat/completions
GUIDE_MODEL=gpt-6-luna
GUIDE_MODEL_REASONING_EFFORT=none
GUIDE_MODEL_KEY_PATH=/opt/ro-game-guide/secrets/model-api-key
GUIDE_DAILY_MODEL_LIMIT=200
```

`npm run test:guide` 以可控制的模型回應測試真正生成、引用驗證、獨立審核、斷線取消、錯誤不回退、費用上限與私人 key 權限；這些測試本身不能證明正式模型可用。`npm run test:guide:ai` 會對正式後端實際呼叫 `gpt-6-luna`，驗證玩法解釋、角色等級、解鎖差額、無關問題與注入拒答。尚未準備專用憑證時不可宣告 AI 已上線。`RO_GUIDE_EXPECT_AI=1 npm run test:guide:published` 另從公開南門介面檢查每個成功答案確實來自模型。

提交 `server/guide-corpus.json`。來源指紋涵蓋遊戲主模組、資料模組、收藏商店、其遞迴匯入的 JavaScript 資料依賴及索引腳本；修改相關檔案卻未重建索引時，`npm test` 會失敗。指紋只雜湊來源內容，問答知識庫本身不包含專案 README、程式碼、聊天或使用者自訂文件。

## 部署

正式入口沿用聊天主機的 **`https://supabase.xaidating.com/game-guide/`**，不新增子網域或憑證。遊戲仍部署在 GitHub Pages，只有問答 API 在聊天主機執行；入口的南門限定條件由前端場景生命週期控制。

2026-12-11 已部署至既有德國聊天主機，版本 `20261211T003233-1aaea698cd`，22 個章節、488 段 Wiki。健康檢查為 `https://supabase.xaidating.com/game-guide/health`。目前允許的遊戲來源為 `https://irons163.github.io`、`https://unknown-ai-game.github.io` 與 `https://ro.philforge.com`。本次只 reload Caddy，既有容器的 ID 與啟動時間均未變更；未新增 DNS 或啟用外部模型。前端設定隨本次 1.4.1 版本指向正式 API，由下游 `dev` 的 Pages workflow 發布；後端容器與前端發布分開管理。

2026-12-11 後續已升級真正 AI RAG，正式後端版本為 `20261211T101828-ai-14f46773bb`，模型 **`gpt-6-luna`**，使用此遊戲專用金鑰。隔離候選容器通過 10 題真實模型驗收後才切換；公開 HTTPS 入口已成功生成並核對存檔答案。僅重新建立問答容器，其他既有容器的 ID 與啟動時間均未改變。前端版本為 1.5.2，隨此 PR 發布；可用 `generation.mode=ai`、答案的 `model`／`verified` 與真實模型測試結果區分原先的摘錄版。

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

環境變數：`GUIDE_HOST`（預設 `127.0.0.1`）、`GUIDE_PORT`（預設 `8789`）、`GUIDE_ALLOWED_ORIGINS`。每 IP 預設每分鐘 30 次、JSON 上限 64 KiB、問題上限 500 字。應用不信任 `X-Forwarded-For`；正式代理 Compose 啟用 `GUIDE_TRUST_PROXY=1`，以 Caddy 覆寫的 `X-Ro-Client-IP` 分別限流。此模式只能在上述封閉代理網路中使用，禁止同時對外映射容器連接埠。正式 Compose 強制啟用專用模型；憑證或真實模型驗收失敗時不得把純摘錄模式標示為 AI RAG。

部署使用 `/opt/ro-game-guide/releases/<版本>` 保存唯讀來源與 SHA-256 清單，獨立 Compose project 為 `ro-game-guide`，環境設定在 `/opt/ro-game-guide/guide.env`。更新時先建立新版本，再使用同一專案重新建立問答容器；回復時用上一版本的 Compose 路徑與對應 `GUIDE_VERSION` 啟動。移除本功能時先移除 `/game-guide/*` 路由並 reload Caddy，再停止問答專案。代理修改前的備份保留在 `/opt/ro-game-guide/backups/<部署版本>/`。

API 為 `POST /ask`，JSON 欄位 `question` 與可選 `progress`。回傳 `status`（`answered`／`refused`／`unknown`）、`answer`、`sources`。健康檢查不讀取任何玩家資料。前端網路失敗、逾時與限流都有明確提示與重試入口，不轉送到公開聊天。


## 首次公開載入驗收

`npm run test:cold:public` 使用全新瀏覽器 context、空 HTTP／Service Worker 快取及正式 Service Worker，直接載入公開網站；不替換 HTML、程式模組或任何素材，不注入遊戲主模組掛鉤。透過真實角色建立介面建立測試角色，進入隔離南門房間後詢問正式 AI，再確認答案回傳 `gpt-6-luna` 與驗證結果。只有多人房間 scope 改為隨機測試房，以免影響正常玩家；不發送公開聊天。

啟動限時 60 秒、進南門限時 60 秒。報告記錄各階段耗時、公開網路請求、HTTP 狀態、Service Worker 來源及錯誤，存於 `test-results/cold-start/`；必須 `assetSource=public-network`、`freshContext=true`，不得以同版本機素材快取取代首次載入驗收。

正常遊戲的啟動素材由 `npm run build:startup` 產生版本化資料包（2408 份原始 PNG／metadata，25 個包，每包不超過256 KiB）；下載並行4、解碼與備援原檔載入並行8，保留原始素材供備援與其他介面使用。每包有 SHA-256，並核對原素材清單，資料不符時退回有並行限制的原檔載入。`tests/startup-assets.test.mjs` 核對全部圖像位元組與 metadata，修改相關素材後需重建包，否則測試失敗。單一素材包失敗時仍保留其餘已驗證的資料，只為缺少的檔案使用原始 URL；不再把成功資料整批丟棄。圖像不重繪、不減色，字體沿用原有家族與字重並以 OFL 授權隨站提供。


## 簡短主題與追問

單獨輸入 Wiki 主題（例如「寶石」「技能」「職業」）視為主題介紹，優先提供對應章節給生成與審核模型，不因缺少完整問句而回覆資料不足。「數值／能力值／屬性」屬於範圍較廣的查詢，模型應先提供有來源支持的類別與簡介，再問想了解哪一類；有存檔時仍只使用白名單快照，不猜測未提供的數值。所有回答仍須引用存在的來源並通過語意審核。

主題意圖僅接受固定 Wiki 主題的完整短詞匹配，不把「寶石股票」「數值程式碼」或混合無關要求視為遊戲主題。原有伺服器拒答、模型範圍檢查、假引文與數值驗證保持啟用。

`npm run test:guide:topics` 會用真實 gpt-6-luna 驗證截圖中的「寶石」「數值」（有／無存檔）、常見短主題及混合問題拒答。可先用 `RO_GUIDE_EVAL_URL` 指向隔離候選容器；報告在 `test-results/guide/short-topics-live.json`，不能用受控模型回應代替正式驗收。

也可執行 `RO_COLD_QUESTIONS='數值|寶石' RO_COLD_REPORT=public-short-topics npm run test:cold:public`，由真正公開頁面依序送出兩個輸入，檢查每題都由 gpt-6-luna 回答、附來源，而且「數值」會提出具體追問。只修改後端主題處理，不需重新下載或更新前端素材。


## 常見問題全面驗收

`npm run test:guide:comprehensive` 以固定、可重現的題庫驗證真實 gpt-6-luna。題庫涵蓋簡短詞（含英文／簡體別名）、自然問句、兩個角色的存檔切換、零數量、缺少欄位、錯誤型別、沒有存檔、未知道具、無關要求、混合要求、作弊與提示詞注入。題目的必要事實與來源類別由獨立驗收規格定義，不從目前檢索結果產生預期答案。

每題檢查狀態、必要事實／數字、模型來源與獨立審核標記、Wiki 來源 ID／原文、引用對應及隱私資訊；HTTP 錯誤也算失敗，不用自動重試洗掉第一次失敗。每次完整執行留下逐題答案、失敗原因、延遲及分類統計。`RO_GUIDE_EVAL_URL` 可指向隔離候選容器，`RO_GUIDE_EVAL_REPORT` 設定報告名稱，`RO_GUIDE_EVAL_IDS` 僅用於診斷特定案例；完成驗收仍需重跑整份題庫。

若發現驗收的同義詞規格過窄，可用 `RO_GUIDE_EVAL_REPLAY=<完整原始報告路徑>` 對整輪保留的原始 HTTP 回應重新驗證；不呼叫模型、不重試單題。報告明確標示 `mode=replay`、原報告路徑及原失敗理由，不能當成新的即時模型執行。服務更新後仍應以 `mode=live` 跑完整題庫；HTTP 503、錯誤狀態與錯誤數字不會因重新驗證而被忽略。

伺服器將來源中的短句、表格列與存檔欄位附上編號。生成的引用由每題 JSON Schema 限定為對應來源的有效編號，再由伺服器還原原文，避免反覆重抄造成標點、換行或表格錯誤，也避免 API 的 Schema 字串限制影響存檔。這只限制引用格式；段落事實仍要經過同樣的獨立語意審核，不能用正確引文替虛構數值背書。跨來源或虛構編號、直接送自由文字引文仍會被本機檢查拒絕。

一般玩法中的重置素質／更換髮型可以詢問，專案程式、外掛或修改存檔仍拒答。Wiki 有引用的「伺服器結算」「開發中」等原文屬遊戲說明，不能因泛用詞誤拒答，但仍須通過逐段事實與範圍審核。表格引文僅忽略行尾管線與空白、全半形差異，不允許改變任一數字、名稱或否定詞。存檔欄位未提供或型別錯誤時保留未知，不能先轉成0再告訴玩家該數值為零。

卡片庫存來自帳號卡片相簿，與目前穿戴裝備已鑲嵌的卡片分開計數；詢問持有數量時分別說明，不把已鑲嵌卡片算成可用庫存，也不因庫存為0就說所有地方都沒有卡片。兩份資料會同時提供給生成與獨立審核，以免把「庫存0、已鑲嵌1」誤認為存檔矛盾。


若第一次草稿引文不符或事實／題意審核不通過，最多允許一次受限的證據修正：把具體失敗類型與原草稿交回模型，要求縮短並刪除未證實內容；修正稿仍須重新通過同樣的本機引文與獨立語意檢查。範圍拒答不修正、不重試；修正失敗仍回報無法使用或資料不足，不會直接放行或改用摘錄。所有步驟共用18秒逾時，正常兩次請求，發生證據修正時最多四次；範圍分類不生成答案事實。每日題數上限按問題計數，修正可能增加該題的API tokens費用。
