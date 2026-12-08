# 三人戰鬥房間服務

這是組隊戰鬥原型，隊長可選原版 11 張關卡與組隊難度（驗證規則見 `standalone-party-protocol.js` 的 `validatePartyTrip`），最多三人，至少兩人且全員準備後可出發。南門與一般聊天沿用德國 Supabase；進入戰鬥後，瀏覽器直接連到這個服務的 WebSocket。服務管理房間、成員憑證、主機交接與封包轉送，怪物邏輯仍由一名玩家端主持，角色與獎勵沿用本機存檔。它不是伺服器權威的反作弊或交易後端。

## 本機試玩

在專案根目錄安裝依賴並啟動房間服務：

```sh
npm ci
npm run party:server
```

另一個終端機啟動遊戲：

```sh
python3 serve_local.py --port 0 --party-server http://127.0.0.1:8787
```

使用三個不同的瀏覽器設定檔，或讓三個測試端各自選擇不同角色。進入南門後按「組隊」；一人建立隊伍並分享邀請連結，另外兩人開啟連結、選擇自己的角色，再進入南門確認加入。邀請連結欄位與房號收在組隊視窗的「其他加入方式」，展開後可用房號加入。全員按「準備」（也可以直接點南門組隊視窗自己那一列的準備按鈕；視窗的「退出」按兩下即離開隊伍），隊長再按「出發」。同一角色的存檔不應同時由多個分頁修改。

新版隊伍使用協定 v2：裝備、卡片、寵物蛋與恢復肉類每人各一份，不進行 Need／Greed 擲骰。經驗與金錢仍使用既有共享經濟同步，寶箱仍由原合作流程處理。服務在記憶體記錄最多 4096 筆掉落收據，斷線重連時補送；客戶端以收據 ID 防止重複入帳。這不把怪物或戰利品運算改成伺服器權威。

組隊治療沿用 `help` 封包，後端不需要重啟。Heal 本體補量不按人數分攤，神化追加脈衝自身 30%、隊友 15%；Sanctuary 治療固定地面範圍內的存活隊友。藥水投擲只治療範圍內血量比例最低且不高於 80% 的一名角色（含自己），補量與回復天賦依施法者原有數值計算。定向藥水使用獨立 `potion` 資料，避免舊版把它當成全隊治療；新版收件者按目標槽位與收據 ID 限定一次套用。所有隊員應更新遊戲以取得完整的治療效果。

快取中的 v1 客戶端仍可使用舊版房間，但不能與 v2 房間混用；隊伍版本不同時需全員更新遊戲。

遊戲預設連到 `https://party.philforge.com/v2/`（Oracle 亞洲節點），上游網頁版與各玩家的 GitHub Pages fork 共用同一個服務。v1 與 v2 平行部署時，v2 容器以獨立 Compose project 綁 localhost:8788，Caddy 將 `/v2/` 前綴移除後轉送，保留舊版連線入口。一般部署仍預設 8787，可用 `PARTY_LOCAL_PORT` 指定平行版本的本機連接埠。

`ALLOWED_ORIGINS` 以逗號分隔，可寫完整來源（`https://ro.philforge.com`），或只在最左側一層使用萬用字元：`https://*.github.io` 允許每位玩家的 `<帳號>.github.io` fork，但不包含 `github.io` 本身或更深的子網域。萬用字元會讓任何 GitHub Pages 網站都能建立房間，請依實際流量調整 `MAX_ROOMS` 並搭配反向代理限流。

`--party-server` 只覆寫本機 HTTP 回應與該開發頁面的連線白名單，原始的 `standalone-party-config.json` 保持關閉狀態。`--port 0` 會使用新連接埠，可避免先前的 Service Worker 開發快取。

## 測試

```sh
npm run test:party
```

房間測試涵蓋三人上限、準備狀態、來源限制、主機權限與主機交接。瀏覽器測試預設隔離外部聊天室依賴，使用南門連線 fixture 與真實的本機 WebSocket 戰鬥服務，適合在 CI 重跑。若要同時驗證真實德國聊天室，可手動執行 `node tests/standalone-party-browser.mjs --live-town`，會使用隔離的聊天房間。

## Oracle 亞洲節點部署準備

Docker 使用支援 ARM64 的 Node 官方映像。先將服務部署到可用的亞洲機器，並提供獨立的 HTTPS 子網域。服務本身只綁在主機的 `127.0.0.1:8787`，由主機上的 Caddy 或既有反向代理處理 TLS 與 WebSocket；`Caddyfile.example` 使用 `BATTLE_DOMAIN` 指定正式域名。

```sh
cp server/.env.example server/.env
docker compose --env-file server/.env -f server/compose.yml up -d --build
```

在 `server/.env` 中設定實際遊戲來源的 `ALLOWED_ORIGINS`；來源只有協定、主機與連接埠，沒有路徑。`MAX_ROOMS` 是房間數硬上限，預設 32 不是吞吐保證，上線前仍需在實際 Oracle 機器壓測。

更新 `standalone-party-protocol.js` 等共用協定檔後，戰鬥服務也要重建容器，否則舊服務仍以舊規則驗證封包（例如拒絕新開放的地圖或難度）。

確認 `https://你的戰鬥域名/health` 可用，且瀏覽器 Origin 設定正確；若前端站點另設 Content Security Policy，也要讓 `connect-src` 允許該戰鬥服務的 HTTPS 與 WSS 網址。之後才將遊戲的 `standalone-party-config.json` 改為：

```json
{"enabled": true, "serverUrl": "https://你的戰鬥域名/"}
```

然後在根目錄執行 `npm run precache` 與 `npm run check:light`，再依原本發布流程部署遊戲。沒有戰鬥服務時保留 `enabled: false`，南門不顯示組隊入口。

## 斷線與資料

房間與進房憑證只存於服務記憶體；每個房間最多三個名額，憑證不會放進對其他隊員廣播的房間資訊。斷線保留名額 30 秒；前端暫停戰鬥並嘗試重連，主機中斷時由在線隊員接手。重新整理頁面或服務重啟不提供戰鬥續接，不能將這個原型視為持久化服務。

服務只轉送經過房間、角色與主機權限檢查的封包，不接受玩家自行宣告發送者身分。房間結束後停止接收戰鬥封包，結算使用遊戲既有的單次防重入保護。公網服務仍需搭配反向代理的連線與流量限制，並在實際機器驗證資源上限。
