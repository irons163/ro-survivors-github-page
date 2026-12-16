# 自架雲端存檔

用 Email 和密碼或一次性驗證碼登入後，遊戲會自動上傳已儲存的進度。新裝置用同一信箱登入後，會在首頁或角色選擇畫面載入雲端備份。還原前會將原有進度存入「存檔紀錄」。

兩台裝置各自修改了同一份存檔，或這個瀏覽器已有來源不同的進度時，遊戲會暫停自動同步。在「雲端存檔」可先預覽，再選擇保留本機進度或載入雲端進度。離線時照常儲存在瀏覽器，重新連線後會再同步。登出後，已套用的進度仍可在這個瀏覽器遊玩。

## 帳號設定

新玩家可在首頁按「註冊帳號」，輸入 Email 和密碼，再輸入信件中的驗證碼。已有帳號可用原本的 Email 和密碼或驗證碼登入。忘記密碼時可先驗證 Email，再設定新密碼。正式站與 xAI Dating 共用帳號密碼。

在「雲端存檔」可以另外認領唯一的玩家 ID。好友邀請與名單用 Supabase 帳號 UUID 對應玩家。登入後可搜尋完整的玩家 ID、送出邀請、接受或拒絕邀請，以及移除好友。玩家 ID 資料表只儲存 ID 和帳號 UUID，現有的資料庫權限只允許玩家讀取自己的資料。

## 啟用

1. 準備一個由網站維運者管理的 Supabase 專案。啟用 Email 登入、新帳號註冊和信箱確認，在 **Magic link or OTP** 及 **Confirm sign up** 兩個範本放入 `{{ .Token }}`，正式站設定可寄給玩家的 SMTP。註冊以信件中的驗證碼完成。登入驗證碼只適用於既有帳號。[Email OTP 設定](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [SMTP 設定](https://supabase.com/docs/guides/auth/auth-smtp)
2. 在該專案執行 [cloud-save.sql](../server/cloud-save.sql) 和 [player-profiles.sql](../server/player-profiles.sql)。存檔與玩家 ID 都用原本的登入帳號識別。[Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
3. 在 [cloud-save-config.json](../ro-survivors-frontend-2026-12-02/cloud-save-config.json) 填入網站的 Supabase HTTPS URL 和 publishable key，或舊版 anon key。此檔隨 GitHub Pages 發布，僅填寫公開用的 key。[Supabase API Keys](https://supabase.com/docs/guides/api/api-keys)
4. 發布後以測試信箱從首頁登入，在第一個裝置建立角色並等待「進度已同步」。另一個瀏覽器設定檔以同一信箱登入後，確認角色自動出現在角色選擇畫面。

正式站共用 `xai-dating-prod` 的 Supabase Auth 與寄信服務。遊戲以 `emailRedirectTo` 標識驗證請求，確認註冊與免密碼登入範本依 `.RedirectTo` 選用 [RO Survivors 驗證信](../server/auth-email/ro-survivors-code.html)，主旨為「RO Survivors 登入驗證碼」。遊戲驗證信由 Cloudflare Email Sending 以 RO Survivors <noreply@ro.philforge.com> 寄出。xAI Dating 的信件沿用原本的 Resend 設定。共用登入服務的 SMTP 轉送方式見 [寄件者設定](../server/auth-email/README.md)。兩個服務共用 Email 登入身分，登入後的遊戲備份寫入專用的 `ro_cloud_saves` 表。套用資料表後若 PostgREST 尚未讀到它，可執行 `notify pgrst, 'reload schema';`。

`allowedOrigins` 用來控制哪些遊戲網頁顯示雲端存檔入口，本機開發網址和未設定這個欄位的自架站可以直接啟用。各自架站可填自己的 Supabase URL 和公開金鑰，並將 `emailSender` 設為該站實際使用的寄件者名稱。如果與另一項服務共用密碼，可填入 `sharedAccountService`，在密碼畫面提示玩家。清空 URL 和公開金鑰後，網站只提供本機存檔及 JSON 匯出、匯入。

自架站可在套用玩家 ID 資料表後執行 [friends.sql](../server/friends.sql)，並在雲端設定開啟 `friendsEnabled`。搜尋結果只顯示玩家 ID 和目前的好友關係，邀請只能由當事人處理。

## 本機驗證

使用 `serve_local.py` 測試其他 Supabase 專案時，須讓本機伺服器的 Content Security Policy 允許該專案的來源。

執行 `node tests/cloud-save-browser.mjs`，使用兩個獨立的 Chrome 設定檔與模擬的 Supabase API 驗證換裝置流程。測試會載入遊戲本身的首頁與角色選擇畫面。正式啟用時另外驗證 Email 投遞與實際 Supabase 專案。
