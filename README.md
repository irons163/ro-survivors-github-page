# RO Survivors github page 網頁版

RO Survivors 是一款受《Ragnarok Online》啟發的生存動作遊戲。選擇職業、迎戰一波波怪物，並在升級時挑選技能。這個版本可直接在瀏覽器用訪客模式單機遊玩，免安裝、免註冊。

**[開始遊戲（原專案網頁版）](https://ro.philforge.com/) （展示用，請玩自己的 github page，避免爆流量）**

## 遊玩方式

1. 開啟網頁後等素材載入，按「開始遊戲」，選擇職業並建立角色。
2. 進入普隆德拉的噴泉廣場，靠近遠征隊長並與他交談。
3. 選擇第一關「普隆德拉原野」，按「出發」並確認難度。
4. 戰鬥中攻擊和技能會自動施放。移動角色避開怪物，升級時選擇要新增或強化的技能。

電腦可用 `WASD`、方向鍵或點擊地面移動，靠近 NPC 後按空白鍵交談。手機可用觸控搖桿移動。

## 南門多人聊天室

在角色選擇畫面選好人物，按「南門聊天室」即可與其他玩家進入同一個普隆德拉南門入口廣場。

- 點擊地面、使用 `WASD`／方向鍵或手機觸控移動。
- 沿用原本的聊天介面，在下方輸入文字並按 Enter；訊息也會顯示在說話人物的頭上。保留「頻道」與「一般」，可使用表情及調整聊天視窗大小。
- 點聊天紀錄中的玩家名字或地圖上的玩家名可開啟密語，也可輸入 `/w "玩家名稱" 訊息`；`/r 訊息` 會回覆最近傳密語給你的人。密語只顯示在雙方聊天紀錄，不會冒出公開泡泡。
- 小地圖標示可活動的區域，地形碰撞與活動邊界會限制人物移動。
- 鏡頭到地形邊緣會停止跟隨，避免靠近城門或使用窄高視窗時露出圖外背景。
- 按「離開廣場」回到角色選擇。角色與單機戰鬥進度仍使用原本的本機存檔。

## 存檔

角色和進度會儲存在瀏覽器的本機儲存空間（Local Storage）。重開機後，用同一個瀏覽器設定檔開啟相同網址即可繼續遊玩。存檔會在清除網站資料時移除，換瀏覽器或裝置時也會使用各自的存檔。

要備份或轉移進度，請在角色選擇畫面按「匯出存檔」，預覽角色與裝備後再按「下載 JSON」。選擇「匯入存檔」後可先預覽，按「備份並匯入」會下載原有存檔，再以選取的檔案取代目前進度。

## 單機版開放內容

- **擴充職業**：建立角色時可直接選擇跆拳、忍者、神槍手，遊戲內 Wiki 也能查看。
- **二轉技能與天賦**：沿用普隆德拉城堡的轉職流程，開放 14 個二轉職業的 84 個技能與 42 棵天賦樹。二轉職業等級從 1 開始，原有一轉天賦、裝備與進度保留。舊版已轉職角色在讀取時接上新流程；若有尚未完成的舊關卡，會等該場結束後再轉換。原一轉職業等級與經驗另存於角色資料中，不會重複重設二轉等級。
- **收藏商店**：與廣場的武器商人交談，再按「收藏商店」。可用卡普拉點數購買 63 件已有完整定義及素材的裝備和 5 張卡片。裝備以第 1 階、普通品質提供，只列出目前角色能使用的品項，不會自動裝備；售價依既有回收價計算，避免買賣套利。
- **無盡之塔**：二轉後與廣場的守塔人交談，依已擊敗的主線 MVP 逐區開放樓層，現有完整內容最高 60 層。計分模式、逐層模式、選技、永久強化及重設皆使用本機進度。逐層模式保留上次通關的樓層與配置；計分模式可儲存後於七天內續玩一次，從未完成樓層的起點恢復。塔進度會一起包含在匯出存檔中。
- **染色**：通過無盡之塔第 30 層解鎖 Bronze Sentry、第 50 層解鎖 Blood Savage、第 60 層解鎖 Black Guard；在龍之城燈籠祭擊敗蛇王一次，必定解鎖 Shadow，與寵物蛋掉落機率無關。解鎖後找造型師套用，既有角色的蛇王擊敗紀錄也會補解鎖。收藏商店不提供染色領取，已取得的染色保留；Ms008 挑戰不計入 Shadow 條件。
- **蛇王寵物**：在龍之城燈籠祭擊敗 Evil Snake Lord，有 1% 基礎機率掉落寵物蛋，套用現有掉落倍率。撿取後結算即可取得；不提供免費領取，已持有的不會重複掉落或重設親密度。Ms008 挑戰維持不掉戰利品。
- **珠寶商**：恢復製作與粉碎分頁，沿用原有配方、成本和品質機率；鑲嵌中的寶石不能拿去粉碎。取下已鑲嵌的寶石仍按原規則銷毀。
- **夢羅克金字塔**：擊敗哥布林王座的 Goblin King 且 GS 達 370 後開放（Lv 41–44，12 分鐘）。不死系怪物波次，3 分鐘出 Ghostring、6 分鐘出 Deviling、9 分鐘出 MVP Osiris。地圖以普隆德拉下水道的格局重繪成砂岩色調，由 `scripts/build-pyramid-map.py` 產生。
- **獸人村**：接續普隆德拉城堡劇情，追進獸人之地救回被 Orc Hero 擄走的公主。擊敗金字塔的 Osiris 且 GS 達 400 後開放（Lv 44–48，12 分鐘）。獸人與哥布林聯軍波次，3 分鐘出 High Orc、6 分鐘出 Goblin Leader、9 分鐘出 MVP Orc Hero，會召喚 Orc Warrior 增援。地圖以未使用的吉芬森林營地重繪成乾燥的獸人之地，關卡卡圖也一併轉色，由 `scripts/build-orc-village-map.py` 產生。
- **迷宮森林**：Baphomet 盤踞的普隆德拉北方森林。擊敗獸人村的 Orc Hero 且 GS 達 430 後開放（Lv 48–52，12 分鐘）。森林與惡魔系怪物波次，後段混入 Baphomet Jr.；3 分鐘出 Giant Whisper、6 分鐘出 Cat o' Nine Tails、9 分鐘出 MVP Baphomet，會瞬移並召喚 Baphomet Jr.，掉落 Majestic Goat 與 Crescent Scythe。地圖以未使用的普隆德拉原野森林重繪成紫色夜林，關卡卡圖由普隆德拉原野夜景轉色，由 `scripts/build-labyrinth-map.py` 產生。
- **克雷斯特漢姆古城**：黑暗之王統治的廢墟古城。擊敗迷宮森林的 Baphomet 且 GS 達 460 後開放（Lv 52–56，12 分鐘）。骷髏與亡靈波次，後段出現 Ghoul、Wraith 與 Khalitzburg；3 分鐘出 Abysmal Knight、6 分鐘出 Skeleton General、9 分鐘出 MVP Dark Lord，會降下黑暗隕石並召喚亡靈騎士，掉落 Bone Helm、Eye of Dullahan 與 Mighty Staff。遊戲素材沒有黑暗之王與深淵騎士的圖，所以兩者以 Osiris 與 Soldier Skeleton 的圖放大並重新上色。地圖以普隆德拉城區重繪成月夜廢城，關卡卡圖由普隆德拉城堡轉色，由 `scripts/build-glast-heim-map.py` 產生。
  這四關開啟「更強的首領」難度時，Osiris、Orc Hero、Baphomet 與 Dark Lord 各多一招紫色預警的高難度技能：金字塔封印、獸人之怒、深淵雷擊、黑暗審判。
- **Ms008 挑戰**：加入已有完整戰鬥實作的 Geffen Dragon Fly、舊版 Goblin Steamrider、Osiris、Orc Hero、Baphomet 與 Dark Lord；其他僅有早期占位數值的頭目不加入。
- **診斷工具**：在設定的畫面分頁開關效能統計，或查看此瀏覽器記錄的事故診斷。

這些變更僅適用單機模式。缺少素材的 Shadow Niff、未完成職業素材、缺少武器型別與模型的 Waghnak，以及已退役的濃縮精煉礦沒有開放。原站帳號、交易與線上排行榜仍需要原站後端；單機塔只記錄本機最佳成績。

## Fork 後發布自己的網頁版

用 GitHub 網頁介面就能完成。這個儲存庫已包含部署工作流程，訪客模式會直接在你的 Pages 網址運作。

### 1. 建立自己的 fork

1. 在右上角按 **Fork**。在 **Owner** 選自己的帳號，**Repository name** 可保留原名或改名。
2. 保留 **Copy the main branch only** 即可，然後按 **Create fork**。接下來都在左上角顯示你帳號名稱的那份儲存庫操作。

![GitHub 儲存庫右上角的 Fork 按鈕](https://docs.github.com/assets/cb-34352/images/help/repository/fork-button.png)

### 2. 設定 GitHub Pages

1. 在你的 fork 上方按 **Settings**，再從左側選單點 **Pages**。
2. 在 **Build and deployment** 底下打開 **Source** 選單，選 **GitHub Actions**。
3. 如果 GitHub 顯示工作流程範本，直接到下一步使用儲存庫已附的部署流程。 [GitHub Pages 設定說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)

![GitHub 儲存庫上方的 Settings 分頁](https://github.com/user-attachments/assets/d8148cc3-a834-4b39-905b-039ae3b50829)

### 3. 執行第一次部署

1. 在你的 fork 上方按 **Actions**。如果 GitHub 跳出啟用工作流程的提示，按畫面上的啟用按鈕。
2. 在左側選 **Deploy RO Survivors to GitHub Pages**，再按列表上方的 **Run workflow**。
3. 在 **Branch** 選你的預設分支，通常是 `main`，再按彈出選單中的綠色 **Run workflow**。
4. 點開新出現的執行紀錄，等 **deploy** 出現綠色勾勾。 [手動執行工作流程說明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)

![GitHub 儲存庫上方的 Actions 分頁](docs/images/github-actions-tab.png)

![GitHub Actions 工作流程頁面的 Run workflow 按鈕](https://github.com/user-attachments/assets/b7becc22-3672-4d46-9baa-934d7260cc50)

### 4. 開啟自己的遊戲網址

部署成功後，回到 **Settings → Pages**，按 **Visit site**。如果沿用原儲存庫名稱，網址通常會是 `https://你的帳號.github.io/ro-survivors-github-page/`。改名後，網址最後一段會使用新的儲存庫名稱。 [查看已發布網站的說明](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site#viewing-your-published-site)

![GitHub Pages 發布成功後的網站網址和 Visit site 按鈕](https://github.com/user-attachments/assets/61e44a0a-001b-435a-8226-959319f3d812)

以後把遊戲檔案的更新推到預設分支，就會自動重新部署。如果原本就有一份較舊的 fork，可以先在 fork 首頁用 **Sync fork** 更新，再執行第一次部署。 [同步 fork 的說明](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/syncing-a-fork)

### 部署卡住時

- **找不到 Run workflow**。先確認在自己的 fork 裡，Actions 已啟用，而且點進了 **Deploy RO Survivors to GitHub Pages** 的頁面。
- **部署顯示 Skipped**。回到 **Run workflow**，選預設分支再執行一次。
- **部署失敗**。在 **Actions** 點進最新的執行紀錄，展開 **deploy** 查看失敗步驟，並確認 **Settings → Pages → Source** 已選 **GitHub Actions**。
- **部署成功但網站暫時顯示 404**。等幾分鐘後，從 **Settings → Pages → Visit site** 再開一次。

[Fork 說明](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/fork-a-repo)

## 同步上游更新

同步會把上游專案的新程式碼更新到你的 fork；部署則把你 fork 裡的遊戲發布到 GitHub Pages。可以手動 Sync fork 更新，或讓 Auto Sync 定時同步。

### 手動同步（Sync fork）

1. 開啟**自己的 fork**，回到 **Code** 分頁，確認選的是預設分支，通常是 `main`。
2. 在檔案列表上方按 **Sync fork**，查看上游有哪些新提交。
3. 按 **Update branch**，把上游更新合併到自己的分支。若顯示 **This branch is not behind the upstream**，表示目前已是最新版本。
4. 若更新包含遊戲程式或部署相關檔案，到 **Actions → Deploy RO Survivors to GitHub Pages** 查看進度，等 **deploy** 出現綠色勾勾後再開啟遊戲。只同步 README 等文件時，不會重新部署。

![GitHub fork 首頁檔案列表上方的 Sync fork 選單](docs/images/github-sync-fork.png)

操作方式可參考 [GitHub 官方同步說明](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/syncing-a-fork)。如果同步時出現衝突，需先解決衝突；**Discard commits** 會捨棄自己的提交，請勿把它當成一般同步按鈕。

### 自動同步（Auto Sync）

**工作流程啟用後就會自動同步**，不需設定變數、Secret 或個人 Token。

**新 fork 第一次需要啟用 Auto Sync 的原因**：GitHub 為了避免每份 fork 都自動執行原專案的排程、產生不必要的運算，會預設停用新 fork 的排程工作流程。因此，fork 時雖然會複製 Auto Sync 的檔案，仍需先在自己的 fork 啟用，排程才會開始執行。這是 GitHub 的平台規則，專案沒有另外加設定開關。[GitHub 官方規則](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)

啟用後，每 6 小時檢查一次上游 `Unknown-ai-game/ro-survivors-github-page` 的最新 `main`，有新提交才同步並執行自己的 Pages 部署；沒有更新就跳過。排程可能延遲。**自動同步不等待上游測試或發布結果**，自己的 Pages 仍會先通過既有輕量檢查才部署。

**首次啟用步驟**：

1. 先完成前面的 GitHub Pages 設定與第一次部署。舊 fork 請先手動 **Sync fork → Update branch**，取得 Auto Sync 工作流程。
2. 在**自己的 fork** 點上方的 **Actions**。若整個 Actions 頁面提示工作流程尚未啟用，先按畫面上的啟用按鈕。
3. 在左側工作流程列表點 **Auto Sync**。若右側顯示停用提示，按 **Enable workflow**；如果沒有停用提示，這一步可略過。
4. 想立即檢查更新時，按 **Run workflow**，在 **Branch** 選預設分支（通常是 `main`），再按彈出選單中的 **Run workflow**。也可以等待下一次排程，不一定要手動執行。
5. 若有同步更新，到 **Actions → Deploy RO Survivors to GitHub Pages** 確認 **deploy** 出現綠色勾勾。若 Auto Sync 顯示「已是最新版本，不需同步或重新部署」，本次沒有另外部署是正常的。

完成啟用後，Auto Sync 就會每 6 小時自動檢查，無需每次再按 **Enable workflow** 或 **Run workflow**。

![在 Actions 左側選擇 Auto Sync](docs/images/github-enable-workflow.png)

在 **Actions** 左側選擇 **Auto Sync**。[啟用工作流程說明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)

**停止自動同步**：到 **Actions → Auto Sync → ⋯ → Disable workflow** 即可。已經啟動的流程需另外到 Actions 取消。手動 Sync fork 與手動部署仍可使用。

**需要手動處理的情況**：

- **fork 有自己的提交或歷史已分岔**：Auto Sync 只做快轉更新，不會自動合併、強制推送或刪除自己的提交。請手動同步並檢查客製修改。
- **上游更新涉及 workflow 權限，或分支保護阻止更新**：流程會停止並保留原分支；請先手動 Sync fork 或依儲存庫規則處理，不需要為了同步而放寬保護或提供個人 Token。
- **同步成功，但部署未啟動或失敗**：到 **Actions → Deploy RO Survivors to GitHub Pages → Run workflow**，選預設分支手動重新部署。Auto Sync 不會追蹤或重試部署；沒有新提交時也不會再次部署。
- **長期沒有自動執行**：公開儲存庫連續 60 天沒有活動時，GitHub 會停用排程；到 **Actions → Auto Sync → Enable workflow** 重新啟用。[GitHub 排程停用規則](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)
