# 自架雲端存檔

每個已驗證的 Email 帳號可儲存一份遊戲進度。登入後可備份這台裝置，也可預覽雲端備份的時間、角色與未完成關卡，再確認還原。若另一台裝置先更新了雲端備份，介面會顯示最新時間，讓玩家重新確認。還原會先把原有進度存入「存檔紀錄」，並在成功後提供原有進度的下載連結。切換帳號或登出後，先前套用的進度仍儲存在這個瀏覽器。

## 啟用

1. 準備一個由網站維運者管理的 Supabase 專案。啟用 Email 登入和新帳號註冊，在 **Magic link or OTP** 及 **Confirm sign up** 兩個範本放入 `{{ .Token }}`，正式站設定可寄給玩家的 SMTP。玩家用信裡的驗證碼登入，第一次驗證會建立帳號。[Email OTP 設定](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [SMTP 設定](https://supabase.com/docs/guides/auth/auth-smtp)
2. 在該專案執行 [cloud-save.sql](../server/cloud-save.sql)。它會建立存檔資料表，並以登入帳號的 ID 控制每筆備份的存取。[Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
3. 在 [cloud-save-config.json](../ro-survivors-frontend-2026-12-02/cloud-save-config.json) 填入網站的 Supabase HTTPS URL 和 publishable key，或舊版 anon key。此檔隨 GitHub Pages 發布，僅填寫公開用的 key。[Supabase API Keys](https://supabase.com/docs/guides/api/api-keys)
4. 發布後以測試信箱從首頁登入，在第一個裝置建立角色並備份，再用另一個瀏覽器設定檔登入同一信箱、還原並確認角色可遊玩。

正式站沿用 `xai-dating-prod` 上的 Supabase Auth 與驗證信，寄件者顯示為 xAI Dating。兩個服務共用 Email 登入身分，遊戲進度只在玩家按下備份後寫入專用的 `ro_cloud_saves` 表。套用資料表後若 PostgREST 尚未讀到它，可執行 `notify pgrst, 'reload schema';`。

`allowedOrigins` 用來控制哪些遊戲網頁顯示雲端存檔入口，本機開發網址和未設定這個欄位的自架站可以直接啟用。各自架站可填自己的 Supabase URL 和公開金鑰，並將 `emailSender` 設為該站實際使用的寄件者名稱。清空 URL 和公開金鑰後，網站只提供本機存檔及 JSON 匯出、匯入。

## 本機驗證

使用 `serve_local.py` 測試其他 Supabase 專案時，須讓本機伺服器的 Content Security Policy 允許該專案的來源。

執行 `node tests/cloud-save-browser.mjs`，使用兩個獨立的 Chrome 設定檔與模擬的 Supabase API 驗證換裝置流程。測試會載入遊戲本身的首頁與角色選擇畫面。正式啟用時另外驗證 Email 投遞與實際 Supabase 專案。
