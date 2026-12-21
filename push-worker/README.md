# rft-push — שירות Web Push לטיימר הפוקוס (Cloudflare Worker)

Cloudflare Worker קל וחינמי שמאפשר ל-**מוכן לשלישי** (PWA, כולל iPhone כשהמסך נעול) לשלוח התראת Web Push בסיום סשן פוקוס — ללא שום ספריות צד-שלישי, באמצעות WebCrypto (`ECDSA P-256`, `ECDH`, `HKDF`, `AES-128-GCM`), Workers KV ו-Cron Trigger שרץ מדי דקה.

## איך זה עובד

1. המשתמש מפעיל התראות פוש באפליקציה (בלחיצת כפתור, וב-iPhone רק לאחר הוספה למסך הבית).
2. הדפדפן מושך את המפתח הציבורי מ-`GET /config` ונרשם דרך `PushManager.subscribe`.
3. כשמתחילים / מאריכים / ממשיכים סשן פוקוס, האפליקציה שולחת `POST /schedule` עם שעת הסיום המדויקת (`fireAtMs`) ומזהה `jobKey = "focus:<sessionId>"`.
4. ה-Worker שומר את המשימה ב-Workers KV תחת שני מפתחות (`job:` ו-`due:` ממוין לפי זמן).
5. ה-Cron Trigger (`* * * * *`) רץ בכל דקה, שולף משימות שהגיע זמנן (עד `now + 30s`), מצפין את ההתראה לפי **RFC 8291 (`aes128gcm`)**, חותם **VAPID (RFC 8292)** ושולח אל שרת ה-Push של Apple / Google / Mozilla / Microsoft.
6. בהשהיה, יציאה מוקדמת או סיום הסשן האפליקציה שולחת `POST /cancel` כדי לבטל את ההתראה המתוזמנת.

סטייה טיפוסית של ה-Cron היא עד כ-±30 שניות. כשהאפליקציה פתוחה ממשיכה לפעול גם ההתראה המקומית והצליל, עם אותו `tag` (`rft-focus-done-<sessionId>`) כך שלא נוצרות כפילויות.

---

## Endpoints

כל התשובות הן בפורמט JSON עם `Cache-Control: no-store`, אכיפת CORS קשיחה לפי `ALLOWED_ORIGINS` (בלי `*` ובלי cookies), ומגבלת גוף בקשה של 4KB.

| נתיב | שיטה | תיאור |
| :--- | :--- | :--- |
| `/config` | `GET` | מחזיר `{ "publicKey": "<VAPID_PUBLIC_KEY>" }`. |
| `/schedule` | `POST` | מתזמן (או מחליף לפי `jobKey`) התראת Push. גוף: `{ subscription: { endpoint, keys: { p256dh, auth } }, jobKey, fireAtMs, title, body, tag, url }`. מחזיר `{ "ok": true }`. |
| `/cancel` | `POST` | מבטל משימה קיימת באופן אידמפוטנטי. גוף: `{ endpoint, jobKey }`. מחזיר `{ "ok": true }`. |

### מנגנוני הגנה (ללא חשבונות משתמשים)
- **CORS קשיח:** בקשות מדפדפן מתקבלות רק מ-Origins המופיעים ב-`ALLOWED_ORIGINS`.
- **רשימה לבנה של שרתי Push:** מתקבלות רק כתובות `https://` של `web.push.apple.com`, `*.push.apple.com`, `fcm.googleapis.com`, `updates.push.services.mozilla.com` ו-`*.notify.windows.com`.
- **מגבלות טווח וכמות:** `fireAtMs` מוגבל לטווח `now - 60s` עד `now + 36h`; לכל `endpoint` מותרות עד 10 משימות ממתינות במקביל; אורכי השדות וגודל הבקשה (4KB) מוגבלים בקשיחות.
- **פרטיות:** ה-Worker לעולם אינו מחזיר מידע על משימות של משתמשים אחרים.

---

## משתני סביבה ו-Bindings

| שם | סוג | חובה | תיאור |
| :--- | :--- | :--- | :--- |
| `PUSH_JOBS` | KV Namespace binding | כן | אחסון משימות מתוזמנות. יש להחליף את `REPLACE_WITH_KV_NAMESPACE_ID` ב-`wrangler.toml`. |
| `VAPID_PUBLIC_KEY` | Var | כן | מפתח ציבורי P-256 uncompressed (65 בתים) בקידוד base64url. |
| `VAPID_PRIVATE_KEY` | **Secret** | כן | מפתח פרטי P-256 (32 בתים) בקידוד base64url. לשמור רק ב-Cloudflare Secrets. |
| `VAPID_SUBJECT` | Var | כן | כתובת איש קשר בפורמט `mailto:you@example.com` או `https://...` (נדרש לפי RFC 8292). |
| `ALLOWED_ORIGINS` | Var | לא | Origins מורשים מופרדים בפסיקים. ברירת מחדל: `https://orilv30-beep.github.io,http://localhost:5173,http://localhost:4173`. |

---

## הוראות פריסה שלב-שלב

1. **יצירת זוג מפתחות VAPID מקומית (מחוץ לריפו):**
   ```bash
   node push-worker/scripts/generate-vapid-keys.mjs /tmp/rft-vapid.env
   ```
   הסקריפט יוצר את הקובץ בהרשאות `600` ומדפיס למסך **רק את המפתח הציבורי ואת נתיב הקובץ** (לא את המפתח הפרטי). אל תכניס קובץ זה ל-git.

2. **התחברות ל-Cloudflare ויצירת KV Namespace** (מתוך תיקיית `push-worker/`):
   ```bash
   cd push-worker
   npx wrangler login
   npx wrangler kv namespace create PUSH_JOBS
   ```
   העתק את ה-`id` שהוחזר והחלף את `REPLACE_WITH_KV_NAMESPACE_ID` בקובץ `push-worker/wrangler.toml`.

3. **הגדרת המפתח הפרטי כ-Secret והגדרת משתני הסביבה:**
   - קרא את `VAPID_PRIVATE_KEY` מהקובץ `/tmp/rft-vapid.env` והזן אותו כ-Secret:
     ```bash
     npx wrangler secret put VAPID_PRIVATE_KEY
     ```
   - הגדר את `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` (למשל `mailto:your@email.com`) ו-`ALLOWED_ORIGINS` בקטע `[vars]` של `wrangler.toml` (או בלוח הבקרה של Cloudflare תחת Workers → `rft-push` → Settings → Variables).

4. **פריסת ה-Worker:**
   ```bash
   npx wrangler deploy
   ```
   לאחר הפריסה תקבל כתובת בסגנון `https://rft-push.<subdomain>.workers.dev`.
   ודא שהיא עונה:
   ```bash
   curl https://rft-push.<subdomain>.workers.dev/config
   ```

5. **חיבור האפליקציה (GitHub Pages / מקומי):**
   - בריפו ב-GitHub: היכנס ל-**Settings → Secrets and variables → Actions → Variables** והוסף משתנה בשם `VITE_PUSH_WORKER_URL` עם כתובת ה-Worker (ללא `/` בסוף).
   - להרצה מקומית: הוסף `VITE_PUSH_WORKER_URL=https://rft-push.<subdomain>.workers.dev` לקובץ `.env`.
   - מחק את קובץ המפתחות הזמני (`/tmp/rft-vapid.env`) לאחר שהמפתחות נשמרו ב-Cloudflare.

---

## מגבלות Free Tier של Cloudflare

- **Workers:** עד 100,000 בקשות ליום, ועד 50 subrequests (כולל קריאות KV ו-`fetch`) בכל ריצת Worker. כדי להישאר בבטחה מתחת למגבלה, כל ריצת Cron מעבדת עד 40 משימות וממשיכה בריצה הבאה.
- **Workers KV (Free Tier):** עד 100,000 קריאות (`get`) ליום, 1,000 כתיבות (`put`) ליום, 1,000 מחיקות (`delete`) ליום ו-**1,000 פעולות `list` ליום**.
  - **שימו לב:** Cron של כל דקה (`* * * * *`) מבצע 1,440 ריצות ביום — כלומר ~1,440 קריאות `list` ביום, מעט מעל תקרת ה-1,000 `list`/יום של KV Free. בשימוש חינמי לחלוטין ניתן לשנות את ה-Cron ב-`wrangler.toml` ל-`*/2 * * * *` (כל 2 דקות = 720 `list`/יום, מתחת לתקרה החינמית, עם סטייה של עד ~דקה), או להשתמש בתוכנית Workers Paid ($5/חודש) להרצה מדויקת מדי דקה.
- **Retries וניקוי:** שגיאות רשת / `429` / `5xx` מנסות שוב בדקות הבאות (עד 3 ניסיונות). מנוי שפג (`404`/`410`) או משימות שעברו יותר מ-10 דקות מזמנן נמחקים אוטומטית.
