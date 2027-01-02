# 工作室行事曆連結

工作室月曆合併 Google 活動及工單開始／預計完成日。預計完成日是 `plannedDueDate` 的馬來西亞日期字串；實際完工繼續使用 `completedAt`，不互相覆寫。舊版製作及實際完工統計保留在可展開區。

## Google 授權與部署

1. 在既有 Google Cloud 專案啟用 Google Calendar API，建立專用 Web OAuth client。設定 OAuth 品牌、受眾及必要的授權使用者；只要求 `calendar.events.readonly` 和 `calendar.calendarlist.readonly`。
2. Authorized JavaScript origins 設為 `https://weiweiwei-studio.github.io`。Popup code flow 換取 token 時的 redirect URI 使用同一個 origin。Client ID 可公開；client secret 只可存入 Secret Manager。
3. 用安全本機檔提供以下結構，透過 Firebase CLI 設定 secret；真實值不能提交至 GitHub：

   ```json
   {"clientId":"WEB_CLIENT_ID","clientSecret":"WEB_CLIENT_SECRET"}
   ```

   ```bash
   firebase functions:secrets:set GOOGLE_CALENDAR_OAUTH --project stock-planner-7ca50 --data-file /private/path/calendar-oauth.json
   firebase deploy --project stock-planner-7ca50 --only functions:workorders,firestore:rules
   ```

4. 先部署後端及規則，再合併前台。`studioCalendar` 綁定該 secret；已有員工工單函式也須更新，才能接受預計完成日欄位。
5. 管理員登入網站，在工作室行事曆展開 Google Calendar 連結與來源，開始連結並允許兩項唯讀 scope，再勾選工作室主日曆、Leave 及馬來西亞假日，儲存來源。
6. OAuth refresh token 與選取日曆存於 `_private_integrations`。前台所有角色（包括管理員）皆不能直接讀寫該 collection；只能透過驗證管理員與來源的 callable。備份程式不讀取該 collection。Google 私人活動僅顯示「私人活動」。
7. 實際驗證重複活動、跨月活動、全天日期、更新、選取來源、解除連結及無權限錯誤。未完成 Google 設定時，頁面須明確顯示尚未連結，不能視為已同步。

OAuth code 單次使用，綁定管理員與十分鐘期限；解除連結會取消待完成的交換。解除本站連結會刪除伺服器 token；Google 帳號內的 app grant 可由帳號持有人另行撤銷。測試狀態的 OAuth app 可能受 Google 的測試者／token 有效期限制，上線前須確認 OAuth 發布狀態及 Google 要求的審核。

參考：
- https://developers.google.com/identity/oauth2/web/guides/use-code-model
- https://developers.google.com/workspace/calendar/api/v3/reference/events/list
- https://developers.google.com/workspace/calendar/api/auth

## 分階段發布

可先發布工單月曆，Google 授權尚未配置時，`GOOGLE_CALENDAR_OAUTH` 使用空 `clientId`／`clientSecret` 的 JSON。後端僅對管理員回傳 `configured: false`，前台顯示待設定並停用 Google 連結，不呼叫 Google Events API。此狀態不代表已同步日曆；取得正式 OAuth client 設定後，更新該 Secret 並重新部署 `studioCalendar`，再完成授權及選取來源。
