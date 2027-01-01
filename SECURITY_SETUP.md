# Admin 登入與 Firebase 安全設定

管理員帳號是 `heyweiweiweimy@gmail.com`。Rie 與 Raina 共用這個帳號；密碼只在 Firebase Authentication 管理，不應提交到 GitHub。員工使用獨立帳號，並由管理員在 `staff_accounts/{Firebase Auth UID}` 啟用；Email 本身不會授予員工權限。

## 員工權限與上線順序

員工可新增／修改不同製作人的工單、填寫完成日期直接入庫，以及查看商品照片、SKU、Garment ID、位置與售價。售價由後端設定；售出、調貨、上架標記、封存、設定、成本與銷售明細僅限管理員。

完成入庫後，員工仍可更正製作人、日期與原有單件照片；件數、入庫位置及退回生產的狀態變更須由管理員處理。切換登入帳號會清除前一帳號的畫面與待送出操作。

已售出、已調貨、已上架、已封存或缺少永久 Garment ID 的舊工單，由管理員修改。每次工單儲存會保留實際建立人／最後修改人與不可覆寫的版本紀錄。

1. 先執行 `npm test`、`npm run check:css`、`npm run test:mobile`、`npm run test:rules`。權限測試需要 Java 21。
2. 確認 Firebase CLI 已登入，目標專案為 `.firebaserc` 的 `stock-planner-7ca50`。
3. **先部署後端與規則，再合併前台**：

   ```bash
   npx -y firebase-tools@16.0.1 deploy --project stock-planner-7ca50 --only functions:workorders,firestore:rules,storage
   ```

   這會部署 `asia-southeast1` 的 `employeeWorkspace` 與 `employeeSaveWorkOrder`。確認 callable 已部署且 Storage 跨服務讀取 Firestore 的權限已啟用；如遇計費方案／IAM／API 前置條件，先完成設定，不要先合併前台。
4. 在 Firebase Authentication 核對使用者 Email 與 UID，為已確認的員工建立 `staff_accounts/{uid}`，內容為 `{name: '員工姓名', enabled: true}`。不可依 Email 猜測 UID，也不要把員工設為管理員。
5. 使用各員工帳號確認只能讀取自己的角色資料；透過服務查看庫存、建立其他製作人的工單、修改並完成入庫。確認實際操作者有記錄，無法改價、售出、調貨、封存或修改已售出工單。
6. 後端就緒後才合併前台，等待 GitHub Pages 更新，再完成管理員與兩個員工帳號的線上驗證。前台本機測試使用模擬帳號，不能替代線上驗證。

停用員工時，將相應 `staff_accounts/{uid}.enabled` 設為 `false`。後端每次呼叫都重新檢查啟用狀態。

員工首次登入時，在登入頁填入已開通的 Email，按「首次登入／重設密碼」自行收取設定郵件並選擇密碼。管理員可建立不含密碼的員工 Auth 帳號；密碼不應共享或提交至版本庫。設定郵件由員工自行點按按鈕後寄出。

## 原管理員登入設定

1. 在 Firebase Console 開啟 **Authentication → Sign-in method → Email/Password**。
2. 在 **Authentication → Users → Add user** 建立 `heyweiweiweimy@gmail.com`，並設定一組強密碼。
3. 合併此 PR，等待 GitHub Pages 更新後，確認能登入網站且資料正常顯示。
4. 登入 Firebase CLI 後，在專案目錄執行：

   ```bash
   npx firebase-tools deploy --only firestore:rules,storage
   ```

5. 登出再登入一次，確認資料讀取、修改及圖片上傳都正常。

## 回復方式

如果第 3 步登入失敗，先回復 GitHub Pages 到合併前版本；此時不要部署規則。如果第 5 步失敗，可在 Firebase Console 的 Firestore Database 與 Storage Rules 頁面回復上一個 rules 版本。
