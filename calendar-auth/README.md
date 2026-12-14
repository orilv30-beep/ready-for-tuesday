# rft-calendar-auth — שירות אימות עמיד ליומן Google

פונקציות Serverless קטנות ל-Vercel Hobby שמממשות OAuth 2.0 Authorization Code Flow עבור Ready for Tuesday, כך שהחיבור ליומן Google שורד גם ב-PWA ב-iOS מעבר לטוקן גישה של שעה.

## מה הפונקציה עושה

- `POST /api/exchange` — מחליפה `code` מ-Google OAuth מול שרת הטוקנים של Google (`redirect_uri=postmessage`), מצפינה את ה-`refresh_token` ב-AES-256-GCM ומחזירה `access_token`, `expires_in`, `scope` ו-`refresh_blob` (או `has_refresh: false` אם Google לא החזירה `refresh_token`). ה-`refresh_token` הגולמי ו-`id_token` לעולם אינם מוחזרים ללקוח.
- `POST /api/refresh` — מפענחת `refresh_blob`, מבקשת `access_token` חדש מ-Google ומחזירה אותו ללקוח (וגם `refresh_blob` חדש אם Google הנפיקה `refresh_token` חדש).
- `POST /api/revoke` — מפענחת `refresh_blob` ושולחת בקשת ביטול ל-Google (best effort; מחזירה `{ "ok": true }` גם אם הביטול נכשל בצד Google).

כל הנתיבים אוכפים CORS קשיח לפי רשימת Origins מורשים בלבד (ללא `*` וללא cookies/credentials), מגבילים בקשות ל-`POST` עם `application/json` עד 8KB, ומחזירים `Cache-Control: no-store`.

## משתני סביבה (להגדרה ב-Vercel בלבד)

### חובה
- `GOOGLE_CLIENT_ID` — מזהה הלקוח של Google OAuth (Web application).
- `GOOGLE_CLIENT_SECRET` — סוד הלקוח של Google OAuth.
- `REFRESH_ENC_KEY` — מפתח הצפנה באורך 32 בתים בקידוד base64 (ניתן לייצר עם `openssl rand -base64 32`).

### אופציונלי
- `ALLOWED_ORIGINS` — רשימת Origins מורשים מופרדת בפסיקים (ברירת מחדל: `https://orilv30-beep.github.io,http://localhost:5173`).
- `GOOGLE_TOKEN_URL` — כתובת יעד להחלפה/חידוש טוקן, לצורכי בדיקות בלבד (ברירת מחדל: `https://oauth2.googleapis.com/token`).
- `GOOGLE_REVOKE_URL` — כתובת יעד לביטול טוקן, לצורכי בדיקות בלבד (ברירת מחדל: `https://oauth2.googleapis.com/revoke`).

## הרצת בדיקות

משורש הריפו:

```bash
npx vitest run calendar-auth
```

או להרצת כל הבדיקות והבדיקה הטיפוסית של הפרויקט:

```bash
npm test
npm run build
```

## פרסום ל-Vercel

1. צור פרויקט Vercel חדש בשם `rft-calendar-auth` מחובר לריפו הזה.
2. הגדר ב-Project Settings את **Root Directory** לערך `calendar-auth`.
3. הגדר את משתני הסביבה (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `REFRESH_ENC_KEY`, ואופציונלית `ALLOWED_ORIGINS`) בסביבת Production/Preview ב-Vercel.
4. אין צורך ב-Build Command או ב-`package.json` נפרד — Vercel מקמפל ומפרסם את קובצי `api/*.ts` ישירות.
