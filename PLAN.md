# תוכנית עבודה מפורטת – אפליקציית "מוכן לשלישי" (ספרינט ראשון–שני)

## 1. מטרת הפרויקט ויישור קו

**"מוכן לשלישי"** היא אפליקציית ווב (`Web / PWA`) בעברית מלאה (`RTL`) ובגישת **Mobile-First** (עם תצוגת Split View מותאמת למחשב), המשמשת כמנוע ספרינט שבועי לניהול הימים החופשיים ממוצאי שבת ועד יום שני בערב.

התוכנית שלהלן מבוססת על קריאה מעמיקה של שלושת מקורות הפרויקט מתיקיית Google Drive:
- כללי הפיתוח והאיכות ([antigravity_workspace_rules.md](./antigravity_workspace_rules.md))
- מסמך האפיון והעיצוב ([spec.md](./spec.md))
- סקיצת 5 המסכים בשפה הנורדית החמה:

![סקיצת העיצוב - 5 מסכי מוכן לשלישי](./גרפיקה אפליקציית ניהול זמן.jpeg)

### עקרונות הליבה שמנחים את הארכיטקטורה
1. **היררכיית 4 הכובעים:** הוראה ובית ספר (60%–70% משעות הבוקר), אולפן (דינמי – עולה לעדיפות 1 כשמתג "פרויקט פתוח" פעיל), בית וסידורים (תקרה קשיחה של 30 דקות בחלון צהריים בלבד), ופרויקטים אישיים (נעולים מאחורי שער החובה).
2. **5 מנגנוני הגנה התנהגותיים (Gatekeepers):** משימת הזנקה נעולה ממוצ"ש עם צעד ראשון של 2 דקות, בלוקים נעולי-כובע במצב פוקוס, שער חובה ויזואלי, עצירה קשיחה בטיימר עם הגדרת "מספיק טוב (80%)" והארכה חד-פעמית של 15 דקות, ומגרסת הסחות (`Parking Lot`) + זיהוי יציאה מהטאב (`visibilitychange`).
3. **שפה עיצובית Warm / Nordic:** רקע שמנת חם (`#FAF6F0`), כרטיסי בז'/לבן עם מסגרות עדינות (`#E2D6C5`), חום עץ עמוק (`#6B4423`) לכפתורים ראשיים, קרמל חם (`#C49A6C`) למדדי התקדמות, וטקסטורת עץ בהיר ייחודית לכרטיס המשימה הפעילה ולטבעת הטיימר.
4. **סטנדרט קוד מחמיר:** TypeScript במצב `strict: true`, תכונות CSS לוגיות בלבד (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`), קומפוננטות קטנות וממוקדות (עד ~150 שורות לקובץ), וללא אמוג'ים או קיצורי דרך בממשק.

---

## 2. החלטות דרושות לאישור ושאלות פתוחות (User Review Required)

> [!IMPORTANT]
> לפני תחילת כתיבת קוד, להלן 4 נקודות מרכזיות שבהן קיימת בחירה ארכיטקטונית או הצטלבות בין `.antigravityrules` ל-`SPEC.md`. ברירת המחדל המומלצת מופיעה בכל סעיף – אשמח לאישור או לשינוי.

1. **בחירת מסגרת הפיתוח (Vite + React מול Next.js):**
   - ב-`.antigravityrules` (סעיף 2) מצוין Next.js כברירת מחדל עם הערה מפורשת לשנות אם `SPEC.md` דורש אחרת.
   - ב-`SPEC.md` (סעיף 9) מוגדר מפורשות: **React + TypeScript + Vite + Tailwind CSS + PWA + Supabase**.
   - **המלצה:** להיצמד ל-`SPEC.md` (**Vite + React + TypeScript `strict: true` + Tailwind CSS + Lucide React + `vite-plugin-pwa`**) עם שכבת `Repository` מופשטת: בשלב 1 שמירה מקומית מלאה (`localStorage` עם Optimistic UI) כדי שהאפליקציה תעבוד מיידית, ומוכנות מלאה לחיבור Supabase + Google Calendar OAuth בשלב 2 (כולל `.env.example` מסודר וללא סודות בקוד).

2. **אייקונים נקיים במקום אמוג'ים (`No Emojis`):**
   - `.antigravityrules` (סעיף 1) אוסר שימוש באמוג'ים ב-UI, בעוד ב-`SPEC.md` ובסקיצה מופיעים סמלים קטנים ליד כותרות וטאבים (עלה, ספר, אוזניות, בית, טיל, מנעול, קפה).
   - **המלצה:** להשתמש באייקוני **`Lucide React`** וקטוריים ומדויקים (`Sprout`, `BookOpen`, `Headphones`, `Home`, `Rocket`, `Lock`, `Coffee`, `Calendar`, `ClipboardList`, `FolderKanban`) צבועים בפלטת הכובעים. כך נשמרת בדיוק הנראות החמה מהסקיצה תוך עמידה מלאה בכללי הפרויקט.

3. **נתוני הדגמה ראשוניים מול פתיחה ריקה:**
   - **המלצה:** בהפעלה ראשונה להציג מצב ריק נקי בעברית עם שני כפתורים ברורים: **"התחל תכנון מוצ"ש"** (זרימה אמיתית מאפס) ו**"טען ספרינט לדוגמה"** (טוען את התרחיש מהסקיצה – יום ראשון, משימות הוראה/אולפן/בופר/סידורים ואירועי יומן לדוגמה – לצורך בחינה מיידית של כל 5 המסכים, עם אפשרות איפוס בכל רגע מההגדרות).

4. **אחסון ומסירת כל הקבצים בתיקיית Google Drive (מקור האמת היחיד):**
   - בהתאם לבקשתך, **כל הקבצים שניצור יישמרו בתיקיית Google Drive של הפרויקט (`אפליקציית ניהול זמן/`, מזהה `1lrkWCF23bSZKlVqe1CscmFEazXYYI7GP`)** תחת המבנה המלא של הפרויקט (`ready-for-tuesday/`), כך שתוכל להוריד ולהמשיך לעבוד מכל מחשב אחר.
   - מכיוון שכלי הבנייה והבדיקה (`npm`, `tsc`, `vitest`, `vite`) דורשים מערכת קבצים מקומית בזמן ריצה, העבודה בזמן הבנייה תתבצע בתיקיית עבודה זמנית בלבד (`/tmp/ready-for-tuesday-build`), בסיום כל שלב כל קובצי הקוד, הקונפיגורציה, הטסטים והתיעוד יועלו/יעודכנו ישירות ל-Google Drive (באמצעות `gdrive mutate mkdir` / `upload` / `update`), ובסיום העבודה התיקייה הזמנית תימחק — כך ש-Google Drive יישאר היעד היחיד שבו נשמרים הקבצים.
   - **הערה טכנית חשובה:** תיקיות נוצרות אוטומטית (`node_modules/` ו-`dist/`) **לא** יועלו ל-Drive (מכילות אלפי קבצים זמניים); בכל מחשב אחר מספיק להוריד את התיקייה מ-Drive ולהריץ `npm install && npm run dev`.

---

## 3. שפה עיצובית וטוקנים (Design Tokens & RTL)

| שימוש | טוקן CSS / Tailwind | ערך צבע | הערות RTL ועיצוב |
| :--- | :--- | :--- | :--- |
| רקע ראשי (Canvas) | `--bg-canvas` | `#FAF6F0` | קרם חם נורדי, `dir="rtl"` ו-`lang="he"` על `<html>` |
| רקע כרטיסים (Surface) | `--bg-surface` / `--bg-surface-muted` | `#FFFFFF` / `#F4EFE6` | `rounded-2xl` (`16px`), מסגרת `1px solid #E2D6C5` |
| צבע מותג ראשי (Primary Wood) | `--brand-primary` / `--brand-primary-hover` | `#6B4423` / `#523319` | כפתורים ראשיים (`rounded-xl`, `12px`), מצב פעיל |
| צבע הדגשה משני (Caramel) | `--brand-caramel` | `#C49A6C` | טבעות התקדמות, תגיות הדגשה, כפתור השהיה |
| טקסטים | `--text-heading` / `--text-body` / `--text-muted` | `#2E241C` / `#5E5045` / `#8C7D70` | גופן `Heebo` (400/500/700) מ-Google Fonts |
| כובע 1: הוראה ובית ספר | `--hat-teaching-bg` / `--hat-teaching-fg` | `#E6ECE1` / `#5A6E4D` | ירוק זית רגוע |
| כובע 2: אולפן | `--hat-studio-bg` / `--hat-studio-fg` | `#F4E1D5` / `#A65E3E` | טרקוטה / אפרסק חם |
| כובע 3: בית וסידורים | `--hat-errands-bg` / `--hat-errands-fg` | `#EFE6D5` / `#7D6548` | חול / בז' חם |
| כובע 4: פרויקטים אישיים | `--hat-projects-bg` / `--hat-projects-fg` | `#EAE6EE` / `#5C5266` | סגול-אבן מאופק + שכבת נעילה בשער החובה |
| בופר לשבוע הבא | `--tier-buffer-bg` / `--tier-buffer-fg` | `#F5E8C7` / `#9E7623` | זהב-חרדל עדין |
| אירוע נעול מ-Google Calendar | `--gcal-bg` / `--gcal-fg` | `#EAE7E1` / `#6E6862` | אפור חם ניטרלי + אייקון מנעול |
| חיוויי מצב (הצלחה / חריגה) | `--status-ok` / `--status-danger` | `#4A6B42` / `#B44332` | משמשים בכרטיס בדיקת הריאליות ובשגיאות |

**פרטים חזותיים ייחודיים מהסקיצה:**
- **טקסטורת עץ בהיר (Light Wood Grain):** תמומש כ-utility class ייעודי (`bg-wood-card`, `bg-wood-ring`) באמצעות שכבות CSS gradients + SVG turbulence עדין (ללא תלות בקובצי תמונה כבדים), ויוחל אך ורק על **כרטיס המשימה הפעילה** במסך היום ועל **טבעת הטיימר** במצב פוקוס.
- **BiDi ופורמט שעות:** שעות (`08:30`, `13:00`), טיימר (`38:42`) ואחוזים (`42%`) ירונדרו עם `dir="ltr"` ו-`tabular-nums` כדי למנוע קפיצות ספרות או היפוך כיוון.
- **חצים וכיווניות:** כל חץ/שברון (`ChevronLeft`, `ChevronRight`, `ArrowLeft`) יותאם במדויק לזרימת RTL (לדוגמה: "המשך לשלב 3" מצביע שמאלה).

---

## 4. מבנה תיקיות מדויק (Directory Structure)

כל קובצי הפרויקט יישמרו ישירות בתיקיית Google Drive: **`אפליקציית ניהול זמן / ready-for-tuesday/`** (מזהה תיקיית אב: `1lrkWCF23bSZKlVqe1CscmFEazXYYI7GP`), במבנה מודולרי המפריד בצורה נקייה בין טיפוסים משותפים, לוגיקה עסקית טהורה, שכבת נתונים ואינטגרציות, ורכיבי ממשק קטנים (עד ~150 שורות לקובץ). קובצי המקור (`spec.md`, `antigravity_workspace_rules.md`, והסקיצה) יישארו בתיקיית האב כפי שהם, ו-`PLAN.md` יישמר אף הוא ב-Drive:

```text
ready-for-tuesday/
├── .antigravityrules
├── SPEC.md
├── README.md
├── .env.example
├── index.html                          # <html lang="he" dir="rtl"> + Heebo font + PWA meta
├── package.json
├── tsconfig.json                       # strict: true, noUncheckedIndexedAccess: true
├── vite.config.ts                      # React + Tailwind + vite-plugin-pwa
├── design/
│   └── design_mockup.jpeg              # עותק ייחוס של סקיצת העיצוב
├── public/
│   ├── manifest.webmanifest            # הגדרות PWA (שם, צבע #FAF6F0, RTL, אייקונים)
│   └── icons/                          # אייקוני PWA (192x192, 512x512, apple-touch-icon)
└── src/
    ├── main.tsx
    ├── App.tsx                         # Shell ראשי, ניווט בין מסכים ומצב פוקוס מלא
    ├── styles/
    │   └── index.css                   # Tailwind + CSS variables (Warm/Nordic) + wood-grain utilities
    │
    ├── types/
    │   └── index.ts                    # מילון הנתונים המשותף (מקור האמת היחיד לכל המסלולים)
    │
    ├── lib/                            # לוגיקה עסקית טהורה (ללא React, ניתנת לבדיקות יחידה)
    │   ├── constants.ts                # מטא-דאטה של 4 הכובעים, תוויות בעברית, צבעים וברירות מחדל
    │   ├── dateUtils.ts                # חישובי שבוע (ראשון-שני), פורמט תאריך בעברית, 24h, חפיפות זמן
    │   ├── capacityEngine.ts           # חישוב קיבולת בוקר פנויה, חריגת שעות, השפעת "פרויקט אולפן פתוח"
    │   ├── gatekeeperEngine.ts         # חוקי שער החובה, תקרת סידורים (30 דק'), בחירת משימת עוגן
    │   ├── sprintLifecycle.ts          # סגירת שני בערב, rollover_count, זיהוי משימות שנדחו פעמיים
    │   └── seedData.ts                 # תרחיש הדגמה ריאליסטי תואם לסקיצה (לטעינה אופציונלית)
    │
    ├── services/                       # שכבת גישה לנתונים ואינטגרציות (Repository Pattern)
    │   ├── repository.ts               # ממשק DataRepository וייצוא המימוש הפעיל (Local / Supabase)
    │   ├── localStorageRepository.ts   # מימוש שלב 1 (MVP) עם אימות נתונים וטיפול בשגיאות אחסון
    │   ├── supabaseRepository.ts       # שלד מתאם מוכן לשלב 2 (קורא ENV בלבד, ללא מפתחות קשיחים)
    │   └── googleCalendarService.ts    # ממשק סנכרון יומן (syncToken, יומן "מוכן לשלישי – ספרינט", מצב דמו/חי)
    │
    ├── store/
    │   └── SprintContext.tsx           # State מרכזי עם Optimistic UI, טעינה, שגיאות ופעולות CRUD
    │
    ├── hooks/
    │   ├── useFocusTimer.ts            # מנוע טיימר מדויק לפי timestamp (שורד רענון) + הארכת 15 דק'
    │   ├── useVisibilityGuard.ts       # האזנה ל-visibilitychange להשהיה וספירת הסחות דעת
    │   └── useMediaQuery.ts            # זיהוי דסקטופ (Split View) מול מובייל
    │
    ├── components/
    │   ├── ui/                         # אבני בניין גנריות לשימוש רוחבי
    │   │   ├── Button.tsx              # כפתורים (primary wood, caramel, outline, ghost, danger)
    │   │   ├── Card.tsx                # כרטיס נורדי + וריאנט wood-grain
    │   │   ├── HatBadge.tsx            # תגית כובע/בופר עם אייקון Lucide וצבע מותאם
    │   │   ├── ProgressRing.tsx        # טבעת אחוזים SVG עם אנימציית מילוי עדינה
    │   │   ├── ToggleSwitch.tsx        # מתג RTL נגיש (לפרויקט אולפן פתוח והגדרות)
    │   │   ├── Modal.tsx               # מודאל/Bottom-Sheet רספונסיבי נגיש
    │   │   └── AsyncStateView.tsx      # קומפוננטות Loading Skeleton, Empty State ו-Error Banner
    │   │
    │   ├── layout/
    │   │   ├── AppHeader.tsx           # כותרת עליונה (לוגו, תאריך, סטטוס אולפן, כפתור הגדרות)
    │   │   ├── BottomNav.tsx           # ניווט תחתון קבוע למובייל (4 לשוניות RTL)
    │   │   └── DesktopShell.tsx        # מעטפת דסקטופ עם ניווט צדדי ותמיכה ב-Split View
    │   │
    │   ├── today/                      # מסך 1: היום (מובייל + Split View)
    │   │   ├── TodayView.tsx           # תיאום מסך היום (Split View בדסקטופ לצד ציר הזמן)
    │   │   ├── SprintProgressPair.tsx  # זוג כרטיסי טבעות: חובות השבוע + בופר לשבוע הבא
    │   │   ├── ActiveTaskHeroCard.tsx  # כרטיס המשימה הפעילה (טקסטורת עץ + צעד ראשון + מספיק טוב + CTA)
    │   │   ├── UpNextList.tsx          # "הבאים בתור (הבוקר)" – 2-3 משימות עוקבות
    │   │   ├── BufferSection.tsx       # משימות מקדמה לשבוע הבא להיום
    │   │   ├── ObligationGateSection.tsx # שכבת פרויקטים אישיים (נעולה עד 100% חובות + מעקף מודע)
    │   │   ├── ErrandsChecklist.tsx    # צ'קליסט סידורים ובית לחלון צהריים (עד 30 דק') + פריטי Parking Lot
    │   │   └── ParkingLotBar.tsx       # שורת הזנה מהירה למגרסת הסחות בתחתית
    │   │
    │   ├── focus/                      # מסך 2: מצב פוקוס נעול
    │   │   ├── FocusModeScreen.tsx     # מסך מלא ללא BottomNav (בלוק נעול-כובע)
    │   │   ├── FocusTopBar.tsx         # כותרת כובע + כפתור "יציאה זמנית" + חיווי משימה X מתוך Y
    │   │   ├── WoodTimerRing.tsx       # טבעת עץ מרכזית + ספירה לאחור + כפתורי "סיימתי!" / "השהה"
    │   │   ├── FocusTaskCard.tsx       # משימה פעילה, תיבת סימון לצעד ראשון נוכחי והגדרת "מספיק טוב"
    │   │   ├── FocusParkingLot.tsx     # מגרסת מחשבות פנימית בתוך הפוקוס
    │   │   ├── HardStopModal.tsx       # מודאל עצירה קשיחה ב-00:00 (סיימתי / +15 דק' חד-פעמי / עצור)
    │   │   └── DistractionReturnBanner.tsx # חיווי חזרה לטאב לאחר visibilitychange
    │   │
    │   ├── motzash/                    # מסך 3: אשף תכנון מוצ"ש
    │   │   ├── MotzashWizardView.tsx   # מנהל 3 השלבים והמצב הזמני של האשף
    │   │   ├── WizardStepper.tsx       # מד שלבים עליון (1. זמינות ויומן ← 2. סל משימות ← 3. הזנקה)
    │   │   ├── Step1Availability.tsx   # משיכת אירועי ראשון-שני וחישוב שעות שיא פנויות
    │   │   ├── Step2TaskBasket.tsx     # 4 קבוצות המשימות + מתג "פרויקט אולפן פתוח" + הוספה מהירה
    │   │   ├── CapacityCheckCard.tsx   # כרטיס בדיקת ריאליות (ירוק מאוזן / אדום חריגה)
    │   │   └── Step3AnchorLock.tsx     # בחירת משימת ההזנקה לראשון בבוקר + צעד ראשון של 2 דקות
    │   │
    │   ├── calendar/                   # מסך 4: היומן שלי
    │   │   ├── CalendarView.tsx        # מסך ציר הזמן המסונכרן (משמש גם בצד שמאל של Split View)
    │   │   ├── CalendarDateHeader.tsx  # בורר תאריך (ראשון/שני + היום) וחיווי סנכרון Google Calendar
    │   │   ├── MorningCapacityStrip.tsx # 3 מדדים: קיבולת בוקר / מתוכנן בספרינט / זמן פנוי שנותר
    │   │   ├── DayTimeline.tsx         # ציר זמן אנכי 08:00–17:00 (או עד afternoon_end)
    │   │   ├── TimelineBlockCard.tsx   # כרטיס בלוק עבודה צבוע לפי כובע או אירוע יומן אפור נעול
    │   │   └── AddBlockModal.tsx       # מודאל "+ הוסף בלוק ליומן" עם בדיקת חפיפות
    │   │
    │   ├── backlog/                    # מסך 5: מחסן משימות (4 הכובעים)
    │   │   ├── BacklogView.tsx         # מסך המחסן הראשי + סיכום תחתון
    │   │   ├── BacklogToolbar.tsx      # חיפוש חופשי + כפתור "+ משימה חדשה"
    │   │   ├── HatTabsBar.tsx          # 4 טאבים עם מונים דינמיים לכל כובע
    │   │   ├── TierFilterPills.tsx     # מסננים מהירים: הכל / חובה / בופר / חוזרות
    │   │   ├── BacklogTaskRow.tsx      # שורת משימה + אזהרת דחייה כפולה + כפתור "בספרינט / + לספרינט"
    │   │   └── RecurringTemplatesSection.tsx # אזור תבניות קבועות שנטענות אוטומטית במוצ"ש
    │   │
    │   └── modals/                     # מודאלים רוחביים
    │       ├── TaskFormModal.tsx       # יצירה ועריכה של משימה (כולל צעד ראשון ו"מספיק טוב")
    │       ├── ObligationOverrideModal.tsx # אישור מעקף מודע לשער החובה
    │       ├── MondayWrapUpModal.tsx   # סיכום שני בערב (אחוזים, מתוכנן מול בפועל, Rollover ופיצול)
    │       └── SettingsModal.tsx       # הגדרות שעות שיא, תקרת סידורים, חיבור Google Calendar וקיצור Focus
    │
    └── __tests__/                      # בדיקות יחידה (Vitest)
        ├── capacityEngine.test.ts
        ├── gatekeeperEngine.test.ts
        └── sprintLifecycle.test.ts
```

---

## 5. מילון הנתונים המשותף (`src/types/index.ts`)

קובץ זה יוגדר ראשון (גל 0) וישמש **חוזה משותף ונעול** עבור כל המסלולים המקבילים (UI, מנועי לוגיקה, שכבת נתונים ויומן). כל השדות תואמים למודל הנתונים בסעיף 8 של `SPEC.md`, בתוספת חוזי UI, סנכרון ומצבים אסינכרוניים:

```ts
// src/types/index.ts

/** 4 הכובעים הקשיחים של המערכת */
export type HatType =
  | 'teaching'          // הוראה ובית ספר (עדיפות 1)
  | 'studio'            // אולפן (עדיפות 2, או 1 במצב פרויקט פתוח)
  | 'home_errands'      // בית וסידורים (תקרה יומית 30 דק', צהריים בלבד)
  | 'personal_projects'; // פרויקטים אישיים (בונוס מאחורי שער החובה)

/** שכבת המשימה בספרינט */
export type TaskTier =
  | 'must_this_week'    // חובה לשבוע הקרוב (שלישי–שישי)
  | 'buffer_next_week'  // מקדמה / בופר לשבוע הבא
  | 'errand'            // סידור / בית
  | 'bonus_project';    // יוזמה צדדית / פרויקט אישי

/** חלון אנרגיה מיועד */
export type EnergySlot = 'morning_peak' | 'afternoon_light';

/** סטטוס מחזור חיי משימה */
export type TaskStatus = 'backlog' | 'planned' | 'in_progress' | 'done';

/** סטטוס ספרינט שבועי */
export type SprintStatus = 'planning' | 'active' | 'completed';

/** תוצאת סשן פוקוס (בהתאם לעצירה הקשיחה) */
export type FocusOutcome = 'completed' | 'paused' | 'stopped_at_limit';

/** לשוניות הניווט הראשיות */
export type AppTab = 'today' | 'calendar' | 'motzash' | 'backlog';

/** יום בספרינט ראשון–שני */
export type SprintDayKey = 'sunday' | 'monday';

/** הגדרות משתמש (UserSettings) */
export interface UserSettings {
  user_id: string;
  morning_peak_start: string;             // HH:mm, ברירת מחדל "08:30"
  morning_peak_end: string;               // HH:mm, ברירת מחדל "13:00"
  afternoon_end: string;                  // HH:mm, ברירת מחדל "19:00"
  daily_home_errands_cap_minutes: number; // ברירת מחדל 30 (טווח 20–45)
  selected_calendar_ids: string[];        // יומנים לקריאת חסימות
  write_calendar_id: string | null;       // יומן "מוכן לשלישי – ספרינט"
  os_focus_shortcut_url?: string;         // אופציונלי, למשל shortcuts://run-shortcut?name=Focus
}

/** ספרינט שבועי (WeeklySprint) */
export interface WeeklySprint {
  id: string;
  user_id: string;
  week_start_date: string;                // ISO date של יום ראשון (YYYY-MM-DD)
  status: SprintStatus;
  has_active_studio_project: boolean;     // מתג "פרויקט אולפן פתוח"
  anchor_task_id: string | null;          // משימת ההזנקה הנעולה לראשון בבוקר
  motzash_completed_at: string | null;    // ISO timestamp
  completed_at: string | null;            // ISO timestamp (סגירת שני בערב)
}

/** משימה (Task) */
export interface Task {
  id: string;
  user_id: string;
  sprint_id: string | null;               // null = במחסן המשימות בלבד
  title: string;
  hat: HatType;
  tier: TaskTier;
  energy_slot: EnergySlot;
  done_definition: string;                // הגדרת "מספיק טוב (80%)"
  first_micro_step: string;               // צעד ראשון זעיר של 2 דקות
  estimated_minutes: number;
  actual_minutes: number;
  status: TaskStatus;
  rollover_count: number;                 // >= 2 מסומן לפיצול או מחיקה
  scheduled_start: string | null;         // ISO datetime
  scheduled_end: string | null;           // ISO datetime
  google_event_id: string | null;
  created_at: string;
  updated_at: string;
}

/** תבנית משימה חוזרת למוצ"ש (RecurringTemplate) */
export interface RecurringTemplate {
  id: string;
  user_id: string;
  title: string;
  hat: HatType;
  tier: TaskTier;
  default_estimated_minutes: number;
  default_done_definition?: string;
  default_first_micro_step?: string;
}

/** פריט במגרסת ההסחות (ParkingLotItem) */
export interface ParkingLotItem {
  id: string;
  user_id: string;
  text: string;
  captured_during_task_id: string | null;
  created_at: string;
  processed: boolean;
}

/** סשן פוקוס נעול (FocusSession) */
export interface FocusSession {
  id: string;
  task_id: string;
  started_at: string;
  ended_at: string | null;
  planned_minutes: number;
  actual_minutes: number;
  extensions_used: 0 | 1;                 // הארכה חד-פעמית של 15 דקות בלבד
  focus_breaks_count: number;             // מונה יציאות מהטאב (visibilitychange)
  outcome: FocusOutcome | null;           // null בזמן שסשן פעיל
}

/** אירוע בציר הזמן (אירוע חיצוני נעול מ-Google Calendar או בלוק ספרינט) */
export interface CalendarEvent {
  id: string;
  source: 'google_external' | 'sprint_block';
  title: string;
  start: string;                          // ISO datetime
  end: string;                            // ISO datetime
  calendar_id?: string;
  is_locked: boolean;                     // true לאירועי Google Calendar חיצוניים
  task_id?: string;                       // קישור למשימת ספרינט (כאשר source === 'sprint_block')
  hat?: HatType;
  tier?: TaskTier;
  is_anchor?: boolean;
}

/** מצב סנכרון מול Google Calendar */
export interface CalendarSyncState {
  status: 'disconnected' | 'syncing' | 'synced' | 'error';
  last_synced_at: string | null;
  sync_token: string | null;
  error_message: string | null;
}

/** סיכום קיבולת בוקר ובדיקת ריאליות */
export interface CapacitySummary {
  morning_peak_total_minutes: number;     // סך חלון הבוקר (למשל 08:30–13:00 × ימים)
  external_blocked_minutes: number;       // חסימות Google Calendar בשעות השיא
  morning_peak_available_minutes: number; // קיבולת פנויה בפועל
  planned_morning_minutes: number;        // סך משימות בוקר מתוכננות
  remaining_morning_minutes: number;      // זמן פנוי שנותר (יכול להיות שלילי בחריגה)
  errands_planned_minutes: number;        // סך סידורים
  errands_cap_minutes: number;            // תקרת סידורים (ברירת מחדל 30 לדקה/יום)
  is_morning_overloaded: boolean;
  is_errands_over_cap: boolean;
  recommended_buffer_minutes: number;     // מצטמצם אוטומטית כשפרויקט אולפן פתוח פעיל
}

/** מדדי התקדמות ושער חובה למסך היום */
export interface SprintProgress {
  must_done: number;
  must_total: number;
  must_percent: number;                   // 0..100
  buffer_done: number;
  buffer_total: number;
  buffer_percent: number;                 // 0..100
  obligation_gate_unlocked: boolean;      // true כש-must_total > 0 && must_done === must_total
}

/** מעטפת אחידה למצבי טעינה / שגיאה / הצלחה */
export interface AsyncState<T> {
  status: 'idle' | 'loading' | 'success' | 'error';
  data: T;
  error: string | null;
}

/** חוזה שכבת הנתונים (מאפשר החלפה חלקה בין LocalStorage ל-Supabase) */
export interface AppSnapshot {
  settings: UserSettings;
  activeSprint: WeeklySprint | null;
  tasks: Task[];
  templates: RecurringTemplate[];
  parkingLot: ParkingLotItem[];
  focusSessions: FocusSession[];
  activeFocusSession: FocusSession | null;
  externalEvents: CalendarEvent[];
}

export interface DataRepository {
  loadSnapshot(): Promise<AppSnapshot>;
  saveSnapshot(snapshot: AppSnapshot): Promise<void>;
  resetAll(): Promise<void>;
}

/** חוזה ספק היומן (דמו מקומי בשלב 1, Google Calendar API בשלב 2) */
export interface CalendarProvider {
  getSyncState(): CalendarSyncState;
  fetchEvents(rangeStartIso: string, rangeEndIso: string): Promise<CalendarEvent[]>;
  upsertSprintBlock(task: Task): Promise<string>; // מחזיר google_event_id
  deleteSprintBlock(googleEventId: string): Promise<void>;
}
```

---

## 6. פירוט המסכים והקומפוננטות לפי העיצוב

כל 5 המסכים בסקיצה ממופים 1:1 לקומפוננטות קטנות וברורות, בתוספת התצוגה הרספונסיבית לדסקטופ ומודאלי המשנה הנדרשים ב-`SPEC.md`:

### מסך 1: מסך היום (`TodayView`) – ברירת המחדל בניווט
- **Header (`AppHeader`):** לוגו "מוכן לשלישי • ספרינט ראשון–שני" עם אייקון עלה, תאריך מלא בעברית (`יום ראשון, 20 בדצמבר`), ותגית טרקוטה דינמית `אולפן: פרויקט פתוח פעיל` כאשר המתג פעיל.
- **מדדי התקדמות (`SprintProgressPair`):** שני כרטיסים זה לצד זה עם `ProgressRing`:
  1. `חובות השבוע (שלישי–שישי)` – אחוז + מונה (`3/7 משימות`).
  2. `מקדמה לשבוע הבא (בופר)` – אחוז + מונה (`1/5 משימות`).
- **כרטיס המשימה הפעילה (`ActiveTaskHeroCard` – טקסטורת עץ בהיר):**
  - תווית הקשר: `המשימה הפעילה כעת • שיא הריכוז (08:30)`
  - `HatBadge` לפי כובע המשימה, כותרת מודגשת, שורת `צעד ראשון | 2 דק'`, שורת `מספיק טוב (80%)`.
  - כפתור ראשי רחב בצבע עץ כהה: `התחל פוקוס (45 דק')` (מכניס ישירות ל-`FocusModeScreen`).
- **הבאים בתור (הבוקר) (`UpNextList`):** רשימה קומפקטית של 2–3 משימות הבוקר הבאות עם משך משוער ותגית כובע + אפשרות החלפה למשימה פעילה.
- **מקדמה לשבוע הבא (`BufferSection`):** משימות בופר מתוכננות להיום עם תגית זהב-חרדל.
- **שכבת פרויקטים אישיים (`ObligationGateSection`):** מוסתרת/נעולה ויזואלית מאחורי "שער החובה" כל עוד `must_percent < 100%`, עם חיווי כמה משימות חובה נותרו וכפתור "פתיחה במעקף מודע" המציג את `ObligationOverrideModal`. ברגע ש-`must_percent === 100%`, השער נפתח אוטומטית עם פידבק מיקרו-חגיגי.
- **סידורים ובית • חלון צהריים (`ErrandsChecklist`):** צ'קליסט מהיר עם חיווי תקרת 30 הדקות והצגת פריטי `ParkingLotItem` שטרם טופלו.
- **שורת מגרסת הסחות (`ParkingLotBar`):** שדה קלט מהיר בתחתית (`צצה הסחת דעת? זרוק אותה לכאן...`) + כפתור `+`.
- **תצוגת דסקטופ (`lg:grid-cols-12` Split View):** במסכים רחבים (1024px+), החצי הימני מציג את רשימת הביצוע המדורגת והחצי השמאלי מציג במקביל את `CalendarView` (ציר הזמן של היום).
- **כפתור "סיכום ספרינט – שני בערב":** מופיע ביום שני (או בתפריט הכותרת) ופותח את `MondayWrapUpModal`.

### מסך 2: מצב פוקוס נעול (`FocusModeScreen`)
- **ללא ניווט תחתון (Hat-Locked):** מחליף את כל מסך האפליקציה ומסתיר לחלוטין את שאר הכובעים והמשימות.
- **סרגל עליון (`FocusTopBar`):** כפתור `יציאה זמנית` (עם אישור קל), כותרת `מצב פוקוס • כובע: [שם הכובע]`, ומחוון התקדמות יומי (`משימה 1 מתוך 3 להיום`).
- **באנר חזרה מהסחה (`DistractionReturnBanner`):** מופיע אוטומטית אם המשתמש עזב את הטאב (`visibilitychange`), מודיע שהטיימר הושהה ורושם `focus_breaks_count + 1`.
- **טבעת טיימר מעץ (`WoodTimerRing`):** טבעת גדולה בטקסטורת עץ עם קשת התקדמות SVG חלקה, ספירה לאחור `dir="ltr"` (`38:42`), `דקות נותרות`, `מתוך 45:00 דקות`, ושני כפתורי פעולה: `סיימתי!` (חום עץ) ו-`השהה` / `המשך` (קרמל). בנוסף, קישור אופציונלי להפעלת `os_focus_shortcut_url` אם הוגדר בהגדרות.
- **כרטיס המשימה הנוכחית (`FocusTaskCard`):** כותרת, תיבה מובלטת עם צ'קבוקס אינטראקטיבי ל-`צעד ראשון נוכחי`, ושורת `הגדרת מספיק טוב (80%)`.
- **מגרסת מחשבות (`FocusParkingLot`):** הזנה מהירה שמכניסה מיידית פריט ל-`ParkingLotItem` עם `captured_during_task_id` והסבר *"נשמר לבלוק הסידורים בצהריים • לא יפריע לך עכשיו"*.
- **תחתית המסך:** משפט מיקוד שקט (`אתה בשיא הריכוז. רק המשימה הזו קיימת עכשיו`) וחיווי `מצב פוקוס נעול` עם אייקון מנעול.
- **מודאל עצירה קשיחה (`HardStopModal`):** קופץ אוטומטית ב-`00:00` ואינו מאפשר "לזלוג" בלי החלטה: `סיימתי!` / `הארכה חד-פעמית של 15 דק'` (פעיל רק אם `extensions_used === 0`) / `עצירה והעברה הלאה`.

### מסך 3: אשף תכנון מוצ"ש (`MotzashWizardView`)
- **מד שלבים (`WizardStepper`):** `1. זמינות ויומן` ← `2. סל משימות` ← `3. משימת הזנקה`.
- **שלב 1 (`Step1Availability`):** טעינת אירועי ראשון–שני מ-`CalendarProvider`, הצגת חלונות שיא הריכוז (`08:30–13:00`) והקיבולת הפנויה המחושבת לכל יום, וטעינה אוטומטית של תבניות קבועות (`RecurringTemplate`) כהצעות לספרינט.
- **שלב 2 (`Step2TaskBasket`):** 4 כרטיסי קבוצות התואמים בדיוק לסקיצה:
  1. `חובות השבוע (שלישי–שישי) • חייב להשלים` + `+ הוסף משימת חובה`
  2. `אולפן` + מתג `פרויקט פתוח פעיל` (כשמופעל: משריין בלוק בוקר ומעדכן אוטומטית את יעד הבופר) + `+ הוסף משימת אולפן`
  3. `מקדמה לשבוע הבא (בופר)`
  4. `סידורים ובית • מוגבל ל-30 דק'` (מתריע אם חוצים את התקרה)
  - **כרטיס בדיקת ריאליות (`CapacityCheckCard`):** מציג שעות מתוכננות מול קיבולת בוקר פנויה (ראשון–שני) עם חיווי ירוק (`לו"ז ריאלי ומאוזן! נשאר זמן בופר`) או התראה אדומה (`חריגה של X דקות מקיבולת הבוקר`).
- **שלב 3 (`Step3AnchorLock`):** בחירת משימת ההזנקה ליום ראשון בבוקר, וידוא/עריכה של `צעד ראשון (2 דק')` ו-`הגדרת מספיק טוב (80%)`, וכפתור `נעל ספרינט והתחל` המעביר למסך היום.

### מסך 4: היומן שלי (`CalendarView`)
- **סרגל תאריך וסנכרון (`CalendarDateHeader`):** מעבר `<` / `היום` / `>` בין ראשון ושני (עם חצים מותאמי RTL), תאריך מלא, וחיווי סטטוס סנכרון (`מסונכרן עם Google Calendar • עודכן לפני דקה` או כפתור סנכרון ידני/חיבור).
- **רצועת קיבולת בוקר (`MorningCapacityStrip`):** 3 מדדים בשורה אחת: `קיבולת בוקר (שיא הריכוז)`, `מתוכנן בספרינט`, `זמן פנוי שנותר`.
- **ציר זמן אנכי (`DayTimeline` + `TimelineBlockCard`):**
  - שעות `08:00–17:00` (מתרחב אוטומטית לפי `afternoon_end` אם יש אירועים מאוחרים יותר).
  - בלוקי עבודה צבועים לפי כובע/שכבה (ירוק זית להוראה + תג `משימת עוגן`, טרקוטה לאולפן, בז' לסידורים, זהב לבופר).
  - אירועי Google Calendar חיצוניים בצבע אפור חם עם אייקון מנעול (`אירוע מהיומן`).
  - לחיצה על בלוק משימה מאפשרת התחלת פוקוס או עריכת תזמון.
- **כפתור `+ הוסף בלוק ליומן` (`AddBlockModal`):** בחירת משימה מהספרינט ושעת התחלה פנויה עם בדיקת התנגשויות מול אירועים נעולים.

### מסך 5: מחסן משימות (`BacklogView`)
- **שורת חיפוש ויצירה (`BacklogToolbar`):** חיפוש מיידי לפי כותרת/הגדרת סיום + כפתור `+ משימה חדשה` (`TaskFormModal`).
- **טאבים ל-4 הכובעים (`HatTabsBar`):** `הוראה (N)`, `אולפן (N)`, `בית וסידורים (N)`, `פרויקטים (N)` עם מונים חיים.
- **מסננים מהירים (`TierFilterPills`):** `הכל`, `חובה לשבוע הקרוב`, `בופר שבוע הבא`, `משימות חוזרות`.
- **רשימת משימות מקובצת (`BacklogTaskRow`):** חלוקה לתתי-כותרות (`חובה לשבוע הקרוב`, `בופר לשבוע הבא`), משך משוער, תגית, התראת דחייה (`נדחתה 2 ספרינטים – מומלץ לפצל או למחוק` כאשר `rollover_count >= 2`), וכפתור דו-מצבי מהיר: `בספרינט` / `+ לספרינט`.
- **תבניות ומשימות קבועות (`RecurringTemplatesSection`):** ניהול תבניות חוזרות (הוספה/עריכה/מחיקה) שנטענות אוטומטית באשף מוצ"ש.
- **פס סיכום תחתון:** `סך הכל X משימות בכובע [שם] • Y כבר בספרינט הנוכחי`.

---

## 7. ארכיטקטורה וזרימת נתונים (Data Flow)

### זרימת הנתונים הכללית (UI ← Store ← Domain ← Storage / Calendar)

```mermaid
flowchart TD
    UI["קומפוננטות מסכים (Today, Focus, Motzash, Calendar, Backlog)"]
    Store["SprintContext (Optimistic UI + AsyncState)"]
    Lib["מנועי לוגיקה טהורים (capacityEngine, gatekeeperEngine, sprintLifecycle)"]
    Repo["DataRepository Interface"]
    Local["LocalStorageRepository (MVP שלב 1)"]
    Supa["SupabaseRepository (שלב 2 + Auth)"]
    Cal["CalendarProvider (Mock / Google Calendar OAuth + syncToken)"]

    UI -->|"פעולות משתמש (CRUD, נעילת ספרינט, פוקוס)"| Store
    Store -->|"חישובים נגזרים (קיבולת, שער חובה, אחוזים)"| Lib
    Lib -->|"CapacitySummary, SprintProgress"| UI
    Store -->|"שמירה אסינכרונית + Rollback בשגיאה"| Repo
    Repo --> Local
    Repo -.->|"החלפה באמצעות ENV"| Supa
    Store <-->|"קריאת חסימות + כתיבת בלוקים"| Cal
```

### זרימת מצב פוקוס נעול, הסחות דעת ועצירה קשיחה

```mermaid
sequenceDiagram
    participant U as משתמש
    participant F as FocusModeScreen
    participant V as useVisibilityGuard
    participant T as useFocusTimer
    participant S as SprintContext

    U->>F: לוחץ "התחל פוקוס" על משימת עוגן
    F->>S: startFocusSession(taskId)
    S-->>F: שומר activeFocusSession עם started_at (שורד רענון)
    F->>T: מתחיל ספירה לאחור לפי timestamp

    opt יציאה מהטאב / הסחה בטלפון
        U->>V: עובר לאפליקציה/טאב אחר (visibilitychange)
        V->>T: משהה טיימר אוטומטית
        V->>S: recordFocusBreak(sessionId)
        U->>F: חוזר לטאב
        F-->>U: מציג DistractionReturnBanner להמשך מודע
    end

    opt מחשבה או סידור צץ בראש
        U->>F: מקליד ב-FocusParkingLot ולוחץ Enter
        F->>S: addParkingLotItem(text, taskId)
        S-->>U: משוב שקט "נשמר לחלון הצהריים" (בלי לעזוב פוקוס)
    end

    T->>F: הטיימר מגיע ל-00:00 (Hard Stop)
    F-->>U: פותח HardStopModal (סיימתי / +15 דק' חד-פעמי / עצור)
    U->>F: בוחר החלטה
    F->>S: finishFocusSession(outcome, actualMinutes)
    S-->>U: מעדכן משימה, טבעות התקדמות ושער חובה
```

### מעגל חיי הספרינט השבועי (3 שלבים)
1. **מוצאי שבת (אשף):** טוען תבניות `RecurringTemplate` + אירועי Google Calendar ← מחשב קיבולת בוקר ← מפעיל/מכבה `has_active_studio_project` ← בוחר סל משימות ← נועל `anchor_task_id` ← הספרינט עובר ל-`active`.
2. **ראשון–שני (ביצוע):** מסך היום מציג את משימת העוגן בראש ← כל סשן פוקוס מעדכן `actual_minutes` וסטטוס ← השלמת 100% מ-`must_this_week` פותחת את שער החובה ← פריטי `ParkingLot` מתנקזים ל-`ErrandsChecklist` של חלון הצהריים.
3. **שני בערב (סגירה):** `MondayWrapUpModal` מסכם אחוזי חובה ובופר + השוואת מתוכנן מול בפועל ← משימות שלא הושלמו מוחזרות אוטומטית ל-`backlog` עם `rollover_count + 1` ← כל משימה עם `rollover_count >= 2` מקבלת הצעה מפורשת לפיצול או מחיקה.

---

## 8. טיפול במקרי קצה (Edge Cases)

כל תצוגה אסינכרונית מחויבת לטפל במפורש ב-3 מצבים בעברית תקנית (`AsyncStateView`), ובנוסף במצבי קצה התנהגותיים וטכניים:

### 8.1 מטריצת מצבי UI לפי מסך (טעינה / ריק / שגיאה)

| מסך | מצב טעינה (Loading) | מצב רשימה ריקה (Empty State) | מצב שגיאה (Error State) |
| :--- | :--- | :--- | :--- |
| **מסך היום** | שלד Skeleton תואם גובה (זוג טבעות + כרטיס עץ + 3 שורות) ללא קפיצות פריסה | אין ספרינט פעיל: *"עדיין לא נבנה ספרינט לשבוע הזה."* + כפתורי **"התחל תכנון מוצ"ש"** / **"טען ספרינט לדוגמה"**. אם כל המשימות הושלמו: *"כל משימות היום הושלמו – מוכן לשלישי!"* | באנר שגיאה עדין בחלק העליון (*"לא הצלחנו לטעון את נתוני הספרינט"*) + כפתור **"נסה שוב"** בלי לאבד את מצב המסך |
| **מצב פוקוס** | שחזור מיידי של `activeFocusSession` מהאחסון לפני הצגת הטיימר | אם נפתח בלי משימה פעילה: *"לא נבחרה משימה למיקוד."* + חזרה ישירה למסך היום | שגיאת שמירת סשן: שמירה מקומית כגיבוי + הודעה *"הסשן נשמר מקומית ויסתנכרן בחידוש החיבור"* |
| **אשף מוצ"ש** | שלד טעינה בעת שליפת אירועי היומן בשלב 1 | מחסן ריק בשלב 2: *"עדיין אין משימות במחסן. הוסף משימת חובה ראשונה כדי להתחיל."* + טופס הוספה מוטמע | כשל במשיכת Google Calendar בשלב 1: ממשיך עם שעות שיא ידניות + אזהרה *"היומן לא זמין כרגע – ניתן להמשיך בתכנון ידני"* |
| **היומן שלי** | קווי ציר זמן במצב pulse + כרטיסי מדדים בטעינה | אין בלוקים או אירועים ליום הנבחר: *"היום הזה פנוי לחלוטין – אפשר לשבץ את בלוק הבוקר הראשון."* + כפתור **"+ הוסף בלוק ליומן"** | תוקף הרשאת Google Calendar פג או אופליין: מציג בלוקי ספרינט מקומיים + פס אזהרה *"הסנכרון עם Google Calendar מושהה"* + כפתור **"חבר מחדש / נסה שוב"** |
| **מחסן משימות** | 5 שורות Skeleton בגובה אחיד | אין משימות בכובע או בחיפוש הנוכחי: *"לא נמצאו משימות תואמות."* + כפתור **"נקה סינון"** או **"+ משימה חדשה"** | שגיאה בשמירה/מחיקה: Rollback אוטומטי של ה-Optimistic UI + הודעת שגיאה ברורה בעברית |

### 8.2 מקרי קצה התנהגותיים וטכניים
1. **רענון דף או סגירת דפדפן באמצע פוקוס:** `useFocusTimer` מחשב זמן נותר לפי `started_at` וזמני השהיה מצטברים השמורים ב-`activeFocusSession`, כך שרענון המסך אינו מאפס את הטיימר.
2. **עצירה קשיחה והארכה חד-פעמית:** ב-`00:00` הטיימר נעצר לחלוטין. כפתור "הארכה של 15 דקות" זמין רק כאשר `extensions_used === 0`. לאחר ניצולו, בסיום ה-15 דקות נותרות רק האפשרויות "סיימתי!" או "עצירה והעברה הלאה".
3. **חריגת קיבולת בוקר (Overload):** `capacityEngine` מזהה מיידית אם `planned_morning_minutes > morning_peak_available_minutes` וצובע את `CapacityCheckCard` באדום עם פער מדויק בדקות והמלצה להוריד משימות בופר.
4. **תקרת סידורים (30 דק'):** הוספת סידור שחורג מ-`daily_home_errands_cap_minutes` מציגה אזהרה מפורשת ואינה מאפשרת שיבוץ סידור לחלון `morning_peak`.
5. **דחייה כפולה (`rollover_count >= 2`):** משימה שלא הושלמה שני ספרינטים רצופים מסומנת בתגית אזהרה הן במחסן והן בסיכום שני בערב, עם פעולות מהירות: **"פצל ל-2 משימות קטנות"** או **"מחק מהמחסן"**.
6. **התנגשות בלוקים ביומן:** `AddBlockModal` מונע שיבוץ בלוק על גבי אירוע Google Calendar נעול (`is_locked: true`) ומציע אוטומטית את החלון הפנוי הקרוב.
7. **שגיאת `localStorage` (נתונים פגומים או מכסה מלאה):** כל קריאה וכתיבה עטופות ב-`try/catch` עם ולידציה מבנית, גיבוי בטוח והודעה מובנת בעברית (לעולם לא מסך לבן).

---

## 9. חלוקה למשימות עצמאיות לביצוע במקביל (Parallel / Swarm Plan)

לאחר אישור התוכנית, העבודה תתבצע ב-3 גלים כדי למנוע התנגשויות קבצים ולאפשר מקביליות מלאה בגל 1:

```mermaid
flowchart LR
    W0["גל 0: תשתית, טוקנים, src/types/index.ts, UI בסיסי ו-Store"]
    TA["מסלול A: מנועי לוגיקה (src/lib) + בדיקות Vitest"]
    TB["מסלול B: מסך היום + שער חובה + סיכום שני בערב"]
    TC["מסלול C: מצב פוקוס נעול + טיימר + visibilitychange"]
    TD["מסלול D: אשף מוצ״ש (3 שלבים) + מחסן 4 הכובעים"]
    TE["מסלול E: מסך היומן שלי + CalendarProvider"]
    W2["גל 2: אינטגרציה, Split View, הגדרות, PWA ובדיקות דפדפן"]

    W0 --> TA
    W0 --> TB
    W0 --> TC
    W0 --> TD
    W0 --> TE
    TA --> W2
    TB --> W2
    TC --> W2
    TD --> W2
    TE --> W2
```

### טבלת בעלות על קבצים (ללא חפיפות בין המסלולים)

| גל / מסלול | תחומי אחריות | קבצים בבעלות בלעדית | תנאי סיום (Definition of Done) |
| :--- | :--- | :--- | :--- |
| **גל 0 (תשתית – טורי)** | אתחול פרויקט Vite+TS+Tailwind, הגדרת `RTL` ו-`Heebo`, נעילת מילון הנתונים, רכיבי UI בסיסיים, שכבת `LocalStorageRepository` ו-`SprintContext` | `index.html`, `vite.config.ts`, `tsconfig.json`, `.env.example`, `src/styles/index.css`, `src/types/index.ts`, `src/lib/constants.ts`, `src/lib/seedData.ts`, `src/services/repository.ts`, `src/services/localStorageRepository.ts`, `src/services/supabaseRepository.ts`, `src/store/SprintContext.tsx`, `src/components/ui/*`, `src/components/layout/*` | `tsc --noEmit` עובר עם 0 שגיאות, מעטפת האפליקציה עולה ב-RTL עם ניווט 4 לשוניות וטוקני צבע ועץ |
| **גל 1 – מסלול A (לוגיקה ובדיקות)** | חישובי זמנים, קיבולת בוקר, מתג פרויקט אולפן, שער חובה, תקרת סידורים, Rollover ובדיקות יחידה | `src/lib/dateUtils.ts`, `src/lib/capacityEngine.ts`, `src/lib/gatekeeperEngine.ts`, `src/lib/sprintLifecycle.ts`, `src/__tests__/*` | כל בדיקות Vitest עוברות ב-100% כולל מקרי קצה (חריגה, דחייה כפולה, פתיחת שער חובה) |
| **גל 1 – מסלול B (מסך היום + סגירה)** | מסך היום המדורג, טבעות התקדמות, כרטיס עץ למשימה הפעילה, שער החובה + מעקף מודע, סידורי צהריים, Parking Lot ומודאל סיכום שני בערב | `src/components/today/*`, `src/components/modals/ObligationOverrideModal.tsx`, `src/components/modals/MondayWrapUpModal.tsx` | עיצוב תואם לסקיצה, תמיכה ב-Loading/Empty/Error, אינטראקציות מלאות עם ה-Store |
| **גל 1 – מסלול C (מצב פוקוס נעול)** | מסך פוקוס מלא ללא ניווט, טבעת טיימר מעץ, `useFocusTimer`, `useVisibilityGuard`, מודאל עצירה קשיחה (+15 דק' חד-פעמי) ו-Parking Lot פנימי | `src/hooks/useFocusTimer.ts`, `src/hooks/useVisibilityGuard.ts`, `src/components/focus/*` | טיימר מדויק ששורד רענון, השהיה אוטומטית ביציאה מהטאב, עצירה קשיחה פועלת |
| **גל 1 – מסלול D (מוצ"ש + מחסן)** | אשף מוצ"ש 3 שלבים + בדיקת קיבולת + מתג אולפן + נעילת עוגן, ומסך מחסן 4 הכובעים + תבניות חוזרות + טופס משימה | `src/components/motzash/*`, `src/components/backlog/*`, `src/components/modals/TaskFormModal.tsx` | זרימת מוצ"ש מלאה מובילה לספרינט פעיל; הוספה/עריכה/סינון/תבניות עובדים במחסן |
| **גל 1 – מסלול E (יומן וסנכרון)** | מסך "היומן שלי", רצועת קיבולת בוקר, ציר זמן `08:00–17:00`, בלוקי כובעים מול אירועים נעולים, מודאל הוספת בלוק ו-`googleCalendarService` | `src/components/calendar/*`, `src/services/googleCalendarService.ts` | ציר זמן מדויק ללא חפיפות, בלוקים צבועים לפי כובע, מצב סנכרון/שגיאה מטופל |
| **גל 2 (אינטגרציה, PWA, QA וסנכרון ל-Drive)** | חיבור `App.tsx`, תצוגת Desktop Split View (`useMediaQuery`), `SettingsModal`, קובצי PWA (`manifest.webmanifest` + Service Worker), `README.md`, בדיקת דפדפן מלאה, **העלאת כל קובצי הפרויקט (ללא `node_modules`/`dist`) לתיקיית Google Drive (`אפליקציית ניהול זמן/ready-for-tuesday/`) וניקוי תיקיית הבנייה הזמנית** | `src/App.tsx`, `src/hooks/useMediaQuery.ts`, `src/components/modals/SettingsModal.tsx`, `public/*`, `README.md`, `PLAN.md` + סנכרון מלא ל-Google Drive | Build נקי, אימות ויזואלי מלא במובייל ובדסקטופ, 0 שגיאות קונסול, ואימות ב-`gdrive readonly tree` שכל הקבצים שמורים ב-Drive בלבד |

---

## 10. תוכנית אימות ובדיקות (Verification Plan)

### בדיקות אוטומטיות
1. **בדיקת טיפוסים מלאה:**
   ```bash
   npx tsc --noEmit
   ```
2. **בדיקות יחידה (Vitest) למנועי הלוגיקה (`src/__tests__/`):**
   ```bash
   npm test
   ```
   - כיסוי חישוב קיבולת בוקר בניכוי אירועי Google Calendar נעולים.
   - כיסוי מתג "פרויקט אולפן פתוח" (שריון בוקר והפחתת יעד הבופר).
   - כיסוי פתיחת שער החובה בדיוק ב-100% חובות שבוע.
   - כיסוי תקרת 30 דקות לסידורים ומניעת שיבוצם בבוקר.
   - כיסוי סגירת שני בערב והעלאת `rollover_count` (כולל סימון לפיצול/מחיקה ב-`>= 2`).
3. **בניית פרודקשן מלאה (כולל PWA bundle):**
   ```bash
   npm run build
   ```

### אימות ידני וויזואלי בדפדפן
לאחר סיום גל 2 נפעיל שרת פיתוח מקומי ונבדוק באמצעות הדפדפן המובנה:
1. **תצוגת מובייל (`375×812`) ודסקטופ (`1280×800` Split View):** אימות `dir="rtl"`, יישור טקסט, אייקוני ניווט מותאמי RTL, גופן `Heebo`, פלטת הצבעים החמה וטקסטורת העץ בכרטיס הפעיל ובטיימר.
2. **זרימה מלאה מקצה לקצה (E2E):**
   - פתיחה במצב ריק ← טעינת הדגמה / הרצת אשף מוצ"ש 3 שלבים ← בדיקת התראת חריגה והתאזנות.
   - מעבר למסך היום ← התחלת פוקוס ← הוספת פריט ל-Parking Lot ← הדמיית עצירה קשיחה (+15 דק' חד-פעמי וסיום משימה) ← בדיקת עדכון טבעות ההתקדמות ופתיחת שער החובה.
   - בדיקת מסך היומן והוספת בלוק + בדיקת מסך המחסן (סינון, טאבים, תבניות חוזרות).
   - בדיקת סיכום שני בערב ו-Rollover.
3. **בדיקת קונסול:** וידוא **0 שגיאות Console / Runtime** בכל המסכים.
