# 主專案發布與下游同步

## 主專案：自動檢查、手動發布

主專案的 Push／PR 只檢查，不部署或推進 `published`。維護者在 **Actions → Deploy RO Survivors to GitHub Pages → Run workflow** 選預設分支，才允許發布。

流程會比較實際遊戲發布檔案與上一次成功 Pages 部署。新的遊戲內容須先通過檢查並成功上線，才推進 `published`；失敗或取消的部署不會推進正式版本。相同遊戲內容不重發 Pages 或 Bot 公告，但手動發布可更新已在線上之遊戲所配套的 CI／文件。

`skip_full_tests` 只省略完整遊戲測試，仍須通過輕量檢查與內容確認。正式版本只允許快速前進；推送與手動執行共用佇列。

## 下游：照常 Fork main，Auto Sync 管理 published

使用者保留 `main` 作預設分支。新版 Auto Sync 只抓上游 `published`，自行建立／快速前進更新自己儲存庫的 `published`；不切換 checkout，也不推送或覆寫 `main`，所以 main 的客製提交不會阻擋正式版同步。

同步有更新時，自動執行 `published` 上的 Pages workflow。下游只有 `published` 可以部署，main 的 Push／手動執行只檢查。內容比較會辨識舊的 main 部署紀錄，避免同一份遊戲因為改分支而重發。

從預設分支手動重跑 Auto Sync，也會補跑 Pages 檢查，讓先前部署失敗的使用者用同一個按鈕重試；內容未變時仍不部署。排程沒有新版本時則略過後續流程。

找不到上游正式版本時會略過，不會改抓 main。自己的 published 若已分岔或超前上游，流程停止並保留原分支，不強制覆寫。

排程從預設分支執行；從非預設分支手動執行是驗證模式，只管理 `codex/published-validation`，並自動跑 Pages 檢查，不部署正式網站。

## 首次設定與舊 fork

新 fork 保留 **Copy the main branch only**，不改預設分支。設定 Pages 為 GitHub Actions 後，啟用並執行一次 Auto Sync 即可建立正式版分支與啟動部署。舊 fork 需更新新版 workflow 一次；一般情況使用 **Sync fork → Update branch**。有客製衝突時先整合工作流程，不丟棄自己的修改。

GitHub Pages 的 github-pages 環境若只允許 main，需由儲存庫管理員一次加入 published 的部署許可，保留其他審核／保護規則。這不需要修改預設分支；內建 GITHUB_TOKEN 沒有 Administration 權限，不能替其他人的 fork 修改這個管理設定。

## 維護正式版的同步工具

若 main 已包含未發布遊戲，可把純 CI／文件更新先合併到 published，再合回 main。對 published 的維護 PR 會比對目前已上線遊戲，遊戲內容不一致就失敗；這不是提早發布開發版的入口。維護分支須合回 main，讓下次手動發布能快速前進，避免分支分岔。

## 開發用 fork：main 同步、dev 驗收

以下配置只套用於開發用下游 `irons163/ro-survivors-github-page`，由該 fork 的儲存庫變數 `RO_FORK_DEVELOPMENT=true` 啟用；不需要修改上游工作流程或建立上游 dev。未設定的 fork 繼續使用上述 `published` 正式版通道。

- 此下游的預設分支為 `dev`，讓 GitHub 排程讀取下游專用工作流程；`main` 保持與上游完全相同。首次轉換前，先把所有獨有提交完整保留到 `dev` 與備份分支，再人工讓 `main` 對齊上游；不可直接丟棄客製內容。
- Auto Sync 只快轉同步上游 `main` 到 fork `main`。如果歷史分岔就停止，不強推、不合併，也不更新 `dev` 或部署網站。
- 遷移完成後，此 fork 的 `main` 使用 `Protect upstream mirror main` 規則集，禁止強推與刪除。規則不要求 PR 或線性歷史，保留上游合併提交的正常快轉同步。這兩項保護只防改寫／刪除歷史，不代替功能內容驗收。
- fork 的 Pages 只接受 `dev`；`main` 與 `published` 不部署。管理員須先在 `github-pages` 環境允許 `dev`。推送或手動執行 `dev` 時，仍通過輕量檢查，且只有遊戲或下游 QA 發布內容與上次不同才部署；QA 變更也會觸發發布。
- 從乾淨的上游 `main` 建立短功能分支；整合到 `dev` 驗收。送上游的 PR 來自功能分支，只包含該功能，不直接把整個 `dev` 合入上游。
- 正常入口維持原本玩法與存檔。經使用者確認，下游額外提供 `/qa/` 網頁入口，預設關閉鎖血與 5 倍速、手動開啟，QA 存檔與載入控制獨立。QA 來源放在正常遊戲目錄外，由 `scripts/stage-pages.mjs` 僅於 `irons163/dev` 發布時產生；不能把整個下游改動帶入上游功能 PR。另保留 `npm run qa` 的本機回應注入模式。

`dev` 的上游更新由開發者以 PR 整合並解決衝突；Auto Sync 不替開發者自動合併未驗收功能。
