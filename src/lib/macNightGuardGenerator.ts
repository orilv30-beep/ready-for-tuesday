import type { NightGuardSettings } from '../types';
import { parseTimeToMinutes } from './dateUtils';
import { isValidSaltHex, isValidSha256Hex } from './nightGuardCrypto';
import { normalizeDomainInput, sanitizeAppName } from './nightGuardEngine';

export const MAC_INSTALLER_FILENAME = 'ready-for-tuesday-night-guard-install.sh';
const FALLBACK_APP_BASE_URL = 'https://orilv30-beep.github.io/ready-for-tuesday/';

export function buildNightGuardRedirectUrl(appBaseUrl: string): string {
  const trimmed = appBaseUrl.trim();
  const withoutHash = trimmed.split('#')[0] ?? '';
  const cleanBase = (withoutHash.split('?')[0] ?? '').trim();

  if (
    !/^https?:\/\//i.test(cleanBase) ||
    /[\s'"`\\<>]/.test(cleanBase)
  ) {
    return `${FALLBACK_APP_BASE_URL}#night-guard?from=safari`;
  }

  return `${cleanBase}#night-guard?from=safari`;
}

function uniqueSanitizedDomains(domains: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of domains) {
    const clean = normalizeDomainInput(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

function uniqueSanitizedApps(apps: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of apps) {
    const clean = sanitizeAppName(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function generateMacNightGuardInstaller(
  config: NightGuardSettings,
  appBaseUrl: string,
): string {
  const warningMin = parseTimeToMinutes(config.warning_time);
  const lockMin = parseTimeToMinutes(config.lock_time);
  const sleepMin = parseTimeToMinutes(config.sleep_time);
  const unlockMin = parseTimeToMinutes(config.unlock_time);
  const repeatInterval = Math.max(
    5,
    Math.min(60, Math.round(config.repeat_interval_minutes || 15)),
  );
  const activeDaysCsv = Array.from(
    new Set(config.active_days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  )
    .sort((a, b) => a - b)
    .join(',');

  const domains = uniqueSanitizedDomains(config.blocked_domains);
  const apps = uniqueSanitizedApps(config.blocked_apps);
  const redirectUrl = buildNightGuardRedirectUrl(appBaseUrl);

  const hasSafePassword =
    isValidSaltHex(config.override_password_salt) &&
    isValidSha256Hex(config.override_password_hash);
  const finalSalt = hasSafePassword ? config.override_password_salt! : '';
  const finalHash = hasSafePassword ? config.override_password_hash! : '';

  const domainsArrayLiteral = domains.map((d) => `'${d}'`).join(' ');
  const appsArrayLiteral = apps.map((a) => `'${a}'`).join(' ');

  return `#!/usr/bin/env bash
set -euo pipefail

# מוכן לשלישי – מתקין שומר לילה ומנעול Mac (Safari + אפליקציות + Sleep)
# תמיכה ב-macOS (User LaunchAgent + חסימת /etc/hosts אופציונלית + שחרור בסיסמת שותף)

if [ "$(uname -s)" != "Darwin" ]; then
  echo "שגיאה: סקריפט זה מיועד למחשבי Mac (macOS) בלבד."
  exit 1
fi

NO_SUDO=0
for arg in "$@"; do
  case "$arg" in
    --no-sudo) NO_SUDO=1 ;;
  esac
done

BASE_DIR="$HOME/.ready-for-tuesday"
AGENT_SCRIPT="$BASE_DIR/night-guard-agent.sh"
OVERRIDE_SCRIPT="$BASE_DIR/override.sh"
CONFIG_FILE="$BASE_DIR/config.env"
UNINSTALL_SCRIPT="$BASE_DIR/uninstall.sh"
OVERRIDE_APP="$HOME/Applications/שחרור שומר לילה.app"
AGENT_LABEL="com.readyfortuesday.nightguard"
AGENT_PLIST="$HOME/Library/LaunchAgents/$AGENT_LABEL.plist"
DAEMON_LABEL="com.readyfortuesday.hostsguard"
DAEMON_SCRIPT="/usr/local/libexec/ready-for-tuesday-hosts-guard.sh"
DAEMON_PLIST="/Library/LaunchDaemons/$DAEMON_LABEL.plist"

if [ -f "$CONFIG_FILE" ]; then
  EXISTING_SALT="$(grep -E '^OVERRIDE_SALT=' "$CONFIG_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d "'" || true)"
  EXISTING_HASH="$(grep -E '^OVERRIDE_HASH=' "$CONFIG_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d "'" || true)"
  if [ -n "$EXISTING_HASH" ] && [ -n "$EXISTING_SALT" ]; then
    echo "קיימת התקנת שומר לילה מוגנת בסיסמת שותף."
    if [ -t 0 ]; then
      IFS= read -r -s -p "הזן סיסמת שותף קיימת כדי לעדכן את ההגדרות: " CURR_PW
      echo ""
    else
      CURR_PW="$(osascript -e 'on run' -e 'text returned of (display dialog "קיימת התקנת שומר לילה מוגנת. הזן סיסמת שותף לעדכון:" default answer "" with hidden answer with title "שומר לילה – מוכן לשלישי" buttons {"ביטול", "אישור"} default button "אישור" cancel button "ביטול")' -e 'end run' 2>/dev/null)" || {
        echo "העדכון בוטל."
        exit 1
      }
    fi
    ACTUAL_CURR_HASH="$(printf '%s:%s' "$EXISTING_SALT" "$CURR_PW" | /usr/bin/shasum -a 256 | awk '{print $1}')"
    if [ "$ACTUAL_CURR_HASH" != "$EXISTING_HASH" ]; then
      echo "שגיאה: סיסמת השותף שגויה. ההתקנה הקיימת לא שונתה."
      exit 1
    fi
  fi
fi

mkdir -p "$BASE_DIR" "$HOME/Library/LaunchAgents" "$HOME/Applications"

cat > "$CONFIG_FILE" <<'EOF_CONFIG'
ENABLED=${config.enabled ? 1 : 0}
ACTIVE_DAYS='${activeDaysCsv}'
WARNING_TIME='${config.warning_time}'
LOCK_TIME='${config.lock_time}'
SLEEP_TIME='${config.sleep_time}'
UNLOCK_TIME='${config.unlock_time}'
WARNING_MIN=${warningMin}
LOCK_MIN=${lockMin}
SLEEP_MIN=${sleepMin}
UNLOCK_MIN=${unlockMin}
REPEAT_INTERVAL_MIN=${repeatInterval}
ENABLE_HOSTS_BLOCK=${config.enable_hosts_block ? 1 : 0}
ENABLE_FORCED_SLEEP=${config.enable_forced_sleep ? 1 : 0}
REDIRECT_URL='${redirectUrl}'
OVERRIDE_SALT='${finalSalt}'
OVERRIDE_HASH='${finalHash}'
BLOCKED_DOMAINS=(${domainsArrayLiteral})
BLOCKED_APPS=(${appsArrayLiteral})
EOF_CONFIG
chmod 600 "$CONFIG_FILE"

cat > "$AGENT_SCRIPT" <<'EOF_AGENT'
#!/usr/bin/env bash
set -u

BASE_DIR="$HOME/.ready-for-tuesday"
CONFIG_FILE="$BASE_DIR/config.env"

if [ ! -f "$CONFIG_FILE" ]; then
  exit 0
fi

# shellcheck disable=SC1090
source "$CONFIG_FILE"

if [ "\${ENABLED:-0}" -ne 1 ]; then
  exit 0
fi

OVERRIDE_FILE="$BASE_DIR/override.env"
if [ -f "$OVERRIDE_FILE" ]; then
  OVERRIDE_UNTIL_EPOCH=0
  # shellcheck disable=SC1090
  source "$OVERRIDE_FILE"
  NOW_EPOCH_CHECK="$(date +%s)"
  if [ "\${OVERRIDE_UNTIL_EPOCH:-0}" -gt "$NOW_EPOCH_CHECK" ]; then
    exit 0
  fi
  rm -f "$OVERRIDE_FILE"
fi

NOW_HH=$((10#$(date +%H)))
NOW_MM=$((10#$(date +%M)))
NOW_MIN=$((NOW_HH * 60 + NOW_MM))

CROSSES_MIDNIGHT=0
if [ "$UNLOCK_MIN" -lt "$WARNING_MIN" ]; then
  CROSSES_MIDNIGHT=1
fi

if [ "$CROSSES_MIDNIGHT" -eq 1 ] && [ "$NOW_MIN" -lt "$UNLOCK_MIN" ]; then
  EFFECTIVE_DATE="$(date -v-1d +%Y-%m-%d)"
  EFFECTIVE_WEEKDAY="$(date -v-1d +%w)"
  ADJUSTED_NOW_MIN=$((NOW_MIN + 1440))
else
  EFFECTIVE_DATE="$(date +%Y-%m-%d)"
  EFFECTIVE_WEEKDAY="$(date +%w)"
  ADJUSTED_NOW_MIN="$NOW_MIN"
fi

IS_ACTIVE_NIGHT=0
case ",$ACTIVE_DAYS," in
  *,"$EFFECTIVE_WEEKDAY",*) IS_ACTIVE_NIGHT=1 ;;
esac

if [ "$IS_ACTIVE_NIGHT" -ne 1 ]; then
  exit 0
fi

NORM_LOCK="$LOCK_MIN"
if [ "$NORM_LOCK" -lt "$WARNING_MIN" ]; then
  NORM_LOCK=$((NORM_LOCK + 1440))
fi

NORM_SLEEP="$SLEEP_MIN"
if [ "$NORM_SLEEP" -lt "$WARNING_MIN" ]; then
  NORM_SLEEP=$((NORM_SLEEP + 1440))
fi

NORM_UNLOCK="$UNLOCK_MIN"
if [ "$NORM_UNLOCK" -le "$WARNING_MIN" ]; then
  NORM_UNLOCK=$((NORM_UNLOCK + 1440))
fi

if [ "$ADJUSTED_NOW_MIN" -lt "$WARNING_MIN" ] || [ "$ADJUSTED_NOW_MIN" -ge "$NORM_UNLOCK" ]; then
  exit 0
fi

find "$BASE_DIR" -name 'state-*.env' -mtime +7 -delete 2>/dev/null || true

STATE_FILE="$BASE_DIR/state-$EFFECTIVE_DATE.env"
WARNED=0
LOCK_NOTIFIED=0
PRE_SLEEP_WARN_EPOCH=0
LAST_SLEEP_EPOCH=0

if [ -f "$STATE_FILE" ]; then
  # shellcheck disable=SC1090
  source "$STATE_FILE"
fi

save_state() {
  cat > "$STATE_FILE" <<EOF_STATE
WARNED=$WARNED
LOCK_NOTIFIED=$LOCK_NOTIFIED
PRE_SLEEP_WARN_EPOCH=$PRE_SLEEP_WARN_EPOCH
LAST_SLEEP_EPOCH=$LAST_SLEEP_EPOCH
EOF_STATE
}

notify_mac() {
  local title="$1"
  local msg="$2"
  osascript -e 'on run argv' -e 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"' -e 'end run' "$title" "$msg" >/dev/null 2>&1 || true
}

alert_mac() {
  local title="$1"
  local msg="$2"
  osascript -e 'on run argv' -e 'display alert (item 1 of argv) message (item 2 of argv) as warning buttons {"הבנתי"} default button 1 giving up after 20' -e 'end run' "$title" "$msg" >/dev/null 2>&1 || true
}

is_app_running() {
  local app="$1"
  if osascript -e 'on run argv' -e 'tell application "System Events" to return (name of processes) contains (item 1 of argv)' -e 'end run' "$app" 2>/dev/null | grep -qx "true"; then
    return 0
  fi
  if [ -d "/Applications/\${app}.app" ] || [ -d "$HOME/Applications/\${app}.app" ] || [ -d "/System/Applications/\${app}.app" ]; then
    if osascript -e 'on run argv' -e 'return application (item 1 of argv) is running' -e 'end run' "$app" 2>/dev/null | grep -qx "true"; then
      return 0
    fi
  fi
  return 1
}

# שלב 1: התראת נחיתה ראשונה
if [ "$ADJUSTED_NOW_MIN" -ge "$WARNING_MIN" ] && [ "$ADJUSTED_NOW_MIN" -lt "$NORM_LOCK" ]; then
  if [ "$WARNED" -ne 1 ]; then
    WARNED=1
    save_state
    notify_mac "שומר לילה – מוכן לשלישי" "התראת נחיתה ($WARNING_TIME): בעוד זמן קצר יוטיוב, נגני הווידאו והמשחקים יינעלו ($LOCK_TIME)."
    alert_mac "התראת נחיתה – $WARNING_TIME" "זה הזמן לסגור לשוניות ולהתכונן לשינה. ב-$LOCK_TIME הדפדפן והנגנים יינעלו, וב-$SLEEP_TIME המחשב יעבור לשינה."
  fi
  exit 0
fi

# שלב 2+: נעילת Safari ואפליקציות
if [ "$ADJUSTED_NOW_MIN" -ge "$NORM_LOCK" ]; then
  if [ "$LOCK_NOTIFIED" -ne 1 ]; then
    LOCK_NOTIFIED=1
    save_state
    notify_mac "שומר לילה – מצב נעילה" "נעילה פעילה ($LOCK_TIME–$UNLOCK_TIME): אתרים מסיחים ונגני וידאו נחסמים כעת."
  fi

  if [ "\${#BLOCKED_DOMAINS[@]}" -gt 0 ] && pgrep -x "Safari" >/dev/null 2>&1; then
    DOMAINS_CSV="$(IFS=,; echo "\${BLOCKED_DOMAINS[*]}")"
    osascript - "$REDIRECT_URL" "$DOMAINS_CSV" >/dev/null 2>&1 <<'APPLESCRIPT' || true
on run argv
  set redirectUrl to item 1 of argv
  set domainsCsv to item 2 of argv
  set AppleScript's text item delimiters to ","
  set blockedDomains to text items of domainsCsv
  set AppleScript's text item delimiters to ""
  set redirectedAlready to false

  tell application "Safari"
    repeat with w in every window
      try
        set tabCount to count of tabs of w
        repeat with idx from tabCount to 1 by -1
          set t to tab idx of w
          set tabUrl to ""
          try
            set tabUrl to URL of t
          end try
          if tabUrl is not missing value and tabUrl is not "" then
            if tabUrl does not contain "#night-guard" then
              set isBlocked to false
              repeat with dom in blockedDomains
                set d to contents of dom
                if d is not "" and tabUrl contains d then
                  set isBlocked to true
                  exit repeat
                end if
              end repeat
              if isBlocked then
                if not redirectedAlready then
                  set URL of t to redirectUrl
                  set redirectedAlready to true
                else
                  close t
                end if
              end if
            end if
          end if
        end repeat
      end try
    end repeat
  end tell
end run
APPLESCRIPT
  fi

  if [ "\${#BLOCKED_APPS[@]}" -gt 0 ]; then
    for app_name in "\${BLOCKED_APPS[@]}"; do
      [ -z "$app_name" ] && continue
      if is_app_running "$app_name"; then
        osascript -e 'on run argv' -e 'tell application (item 1 of argv) to quit' -e 'end run' "$app_name" >/dev/null 2>&1 || true
        notify_mac "שומר לילה – מוכן לשלישי" "האפליקציה $app_name נסגרה לשמירה על שעות השינה."
      fi
    done
  fi
fi

# שלב 3: הרדמת Mac בטוחה (חוזרת כל REPEAT_INTERVAL_MIN דקות)
if [ "\${ENABLE_FORCED_SLEEP:-1}" -eq 1 ]; then
  NOW_EPOCH="$(date +%s)"
  INTERVAL_SEC=$((REPEAT_INTERVAL_MIN * 60))

  if [ "$ADJUSTED_NOW_MIN" -eq "$((NORM_SLEEP - 1))" ] && [ "$PRE_SLEEP_WARN_EPOCH" -eq 0 ]; then
    PRE_SLEEP_WARN_EPOCH="$NOW_EPOCH"
    save_state
    notify_mac "שומר לילה – הרדמה בעוד דקה" "המחשב ייכנס למצב שינה ב-$SLEEP_TIME. שמור עבודה פתוחה."
  fi

  if [ "$ADJUSTED_NOW_MIN" -ge "$NORM_SLEEP" ]; then
    ELAPSED=$((NOW_EPOCH - LAST_SLEEP_EPOCH))
    if [ "$LAST_SLEEP_EPOCH" -eq 0 ] || [ "$ELAPSED" -ge "$INTERVAL_SEC" ]; then
      LAST_SLEEP_EPOCH="$NOW_EPOCH"
      save_state
      notify_mac "שומר לילה – לילה טוב" "המחשב עובר למצב שינה כעת. נתראה בשיא הבוקר!"
      sleep 5
      pmset sleepnow >/dev/null 2>&1 || true
    elif [ "$ELAPSED" -ge "$((INTERVAL_SEC - 60))" ] && [ "$PRE_SLEEP_WARN_EPOCH" -lt "$LAST_SLEEP_EPOCH" ]; then
      PRE_SLEEP_WARN_EPOCH="$NOW_EPOCH"
      save_state
      notify_mac "שומר לילה – הרדמה בעוד דקה" "עדיין ער? המחשב יחזור למצב שינה בעוד כדקה."
    fi
  fi
fi
EOF_AGENT
chmod 700 "$AGENT_SCRIPT"

cat > "$OVERRIDE_SCRIPT" <<'EOF_OVERRIDE'
#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="$HOME/.ready-for-tuesday"
CONFIG_FILE="$BASE_DIR/config.env"
OVERRIDE_FILE="$BASE_DIR/override.env"

USE_CLI=0
for arg in "$@"; do
  case "$arg" in
    --cli) USE_CLI=1 ;;
  esac
done

IS_TTY=0
if [ "$USE_CLI" -eq 1 ] || [ -t 0 ]; then
  IS_TTY=1
fi

if [ ! -f "$CONFIG_FILE" ]; then
  echo "שגיאה: שומר הלילה אינו מותקן על Mac זה."
  exit 1
fi

# shellcheck disable=SC1090
source "$CONFIG_FILE"

show_alert() {
  local title="$1"
  local msg="$2"
  if [ "$IS_TTY" -eq 1 ]; then
    echo "$title: $msg"
  else
    osascript -e 'on run argv' -e 'display alert (item 1 of argv) message (item 2 of argv) buttons {"אישור"} default button 1' -e 'end run' "$title" "$msg" >/dev/null 2>&1 || true
  fi
}

if [ -n "\${OVERRIDE_HASH:-}" ] && [ -n "\${OVERRIDE_SALT:-}" ]; then
  INPUT_PW=""
  if [ "$IS_TTY" -eq 1 ]; then
    IFS= read -r -s -p "הזן סיסמת שותף לנטרול שומר הלילה: " INPUT_PW
    echo ""
  else
    INPUT_PW="$(osascript -e 'on run' -e 'set dlg to display dialog "הזן סיסמת שותף לנטרול זמני של שומר הלילה:" default answer "" with hidden answer with title "שומר לילה – מוכן לשלישי" buttons {"ביטול", "אישור"} default button "אישור" cancel button "ביטול"' -e 'return text returned of dlg' -e 'end run' 2>/dev/null)" || exit 1
  fi
  ACTUAL_HASH="$(printf '%s:%s' "$OVERRIDE_SALT" "$INPUT_PW" | /usr/bin/shasum -a 256 | awk '{print $1}')"
  if [ "$ACTUAL_HASH" != "$OVERRIDE_HASH" ]; then
    show_alert "סיסמה שגויה" "סיסמת השותף שהוזנה אינה תואמת. שומר הלילה נשאר פעיל."
    exit 1
  fi
fi

NOW_EPOCH="$(date +%s)"
HAS_ACTIVE=0
if [ -f "$OVERRIDE_FILE" ]; then
  OVERRIDE_UNTIL_EPOCH=0
  # shellcheck disable=SC1090
  source "$OVERRIDE_FILE"
  if [ "\${OVERRIDE_UNTIL_EPOCH:-0}" -gt "$NOW_EPOCH" ]; then
    HAS_ACTIVE=1
  fi
fi

ACTION=""
if [ "$IS_TTY" -eq 1 ]; then
  echo "בחר פעולה:"
  echo "1) נטרול לשעה אחת"
  echo "2) נטרול לשאר הלילה (עד $UNLOCK_TIME)"
  if [ "$HAS_ACTIVE" -eq 1 ]; then
    echo "3) הפעל נעילה מחדש כעת"
  fi
  echo "0) ביטול"
  IFS= read -r -p "בחירה: " CHOICE
  case "$CHOICE" in
    1) ACTION="hour" ;;
    2) ACTION="night" ;;
    3)
      if [ "$HAS_ACTIVE" -eq 1 ]; then
        ACTION="cancel"
      else
        exit 0
      fi
      ;;
    *) exit 0 ;;
  esac
else
  PICKED="$(osascript - "$UNLOCK_TIME" "$HAS_ACTIVE" 2>/dev/null <<'APPLESCRIPT' || true
on run argv
  set unlockTime to item 1 of argv
  set hasActive to item 2 of argv
  set opts to {"שעה אחת", "לשאר הלילה (עד " & unlockTime & ")"}
  if hasActive is "1" then
    set opts to {"שעה אחת", "לשאר הלילה (עד " & unlockTime & ")", "הפעל נעילה מחדש"}
  end if
  set picked to choose from list opts with title "שומר לילה – שחרור חירום" with prompt "בחר משך נטרול זמני:" default items {"שעה אחת"} OK button name "אשר" cancel button name "ביטול"
  if picked is false then return ""
  return item 1 of picked
end run
APPLESCRIPT
)"
  case "$PICKED" in
    "שעה אחת") ACTION="hour" ;;
    "לשאר הלילה"*) ACTION="night" ;;
    "הפעל נעילה מחדש") ACTION="cancel" ;;
    *) exit 0 ;;
  esac
fi

if [ "$ACTION" = "cancel" ]; then
  rm -f "$OVERRIDE_FILE"
  show_alert "שומר הלילה הופעל מחדש" "הגנת הלילה חזרה לפעול באופן מלא."
  exit 0
fi

if [ "$ACTION" = "hour" ]; then
  TARGET_EPOCH=$((NOW_EPOCH + 3600))
else
  NOW_HH=$((10#$(date +%H)))
  NOW_MM=$((10#$(date +%M)))
  NOW_MIN=$((NOW_HH * 60 + NOW_MM))
  if [ "$NOW_MIN" -lt "$UNLOCK_MIN" ]; then
    DIFF_MIN=$((UNLOCK_MIN - NOW_MIN))
  else
    DIFF_MIN=$((1440 - NOW_MIN + UNLOCK_MIN))
  fi
  if [ "$DIFF_MIN" -lt 15 ]; then
    DIFF_MIN=15
  fi
  TARGET_EPOCH=$((NOW_EPOCH + DIFF_MIN * 60))
fi

cat > "$OVERRIDE_FILE" <<EOF_OVR
OVERRIDE_UNTIL_EPOCH=$TARGET_EPOCH
EOF_OVR
chmod 600 "$OVERRIDE_FILE"

UNTIL_LABEL="$(date -r "$TARGET_EPOCH" +%H:%M 2>/dev/null || echo "$UNLOCK_TIME")"
show_alert "שומר הלילה שוחרר זמנית" "שומר הלילה הושהה עד $UNTIL_LABEL. Safari, האפליקציות וההרדמה משוחררים כעת (חסימת /etc/hosts מתעדכנת תוך עד 30 שניות)."
EOF_OVERRIDE
chmod 700 "$OVERRIDE_SCRIPT"

rm -rf "$OVERRIDE_APP"
osacompile -o "$OVERRIDE_APP" -e 'do shell script "/bin/bash " & quoted form of (POSIX path of (path to home folder) & ".ready-for-tuesday/override.sh")' >/dev/null 2>&1 || true

cat > "$AGENT_PLIST" <<EOF_PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$AGENT_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$AGENT_SCRIPT</string>
  </array>
  <key>StartInterval</key>
  <integer>15</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$BASE_DIR/agent.log</string>
  <key>StandardErrorPath</key>
  <string>$BASE_DIR/agent.err.log</string>
</dict>
</plist>
EOF_PLIST

USER_UID="$(id -u)"
launchctl bootout "gui/$USER_UID" "$AGENT_PLIST" >/dev/null 2>&1 || launchctl unload "$AGENT_PLIST" >/dev/null 2>&1 || true
if ! launchctl bootstrap "gui/$USER_UID" "$AGENT_PLIST" >/dev/null 2>&1; then
  launchctl load -w "$AGENT_PLIST"
fi

# בקשת הרשאת אוטומציה מראש ל-Safari ו-System Events כדי שלא תיתקע בלילה
osascript -e 'tell application "System Events" to return name of first process' >/dev/null 2>&1 || true
if pgrep -x "Safari" >/dev/null 2>&1; then
  osascript -e 'tell application "Safari" to count of windows' >/dev/null 2>&1 || true
fi

HOSTS_INSTALLED=0
if [ "${config.enable_hosts_block ? 1 : 0}" -eq 1 ] && [ "$NO_SUDO" -eq 0 ] && [ "${domains.length}" -gt 0 ]; then
  echo ""
  echo "להפעלת חסימת דומיינים ברמת המערכת (/etc/hosts) נדרשת סיסמת מנהל של macOS (אופציונלי):"
  if sudo -v; then
    TMP_DAEMON_SCRIPT="$(mktemp)"
    cat > "$TMP_DAEMON_SCRIPT" <<'EOF_DAEMON'
#!/usr/bin/env bash
set -u

CONFIG_FILE="$1"
if [ ! -f "$CONFIG_FILE" ]; then
  exit 0
fi

# shellcheck disable=SC1090
source "$CONFIG_FILE"

HOSTS_FILE="/etc/hosts"
MARKER_START="# >>> READY-FOR-TUESDAY NIGHT GUARD >>>"
MARKER_END="# <<< READY-FOR-TUESDAY NIGHT GUARD <<<"
STATE_MARKER="/var/run/ready-for-tuesday-hosts.state"

strip_block() {
  local tmp
  tmp="$(mktemp)"
  awk -v s="$MARKER_START" -v e="$MARKER_END" '
    $0 == s { skip=1; next }
    $0 == e { skip=0; next }
    !skip { print }
  ' "$HOSTS_FILE" > "$tmp"
  cat "$tmp" > "$HOSTS_FILE"
  rm -f "$tmp"
}

flush_dns() {
  dscacheutil -flushcache >/dev/null 2>&1 || true
  killall -HUP mDNSResponder >/dev/null 2>&1 || true
}

SHOULD_BLOCK=0
if [ "\${ENABLED:-0}" -eq 1 ] && [ "\${ENABLE_HOSTS_BLOCK:-0}" -eq 1 ]; then
  OVERRIDE_FILE="$(dirname "$CONFIG_FILE")/override.env"
  OVERRIDE_ACTIVE=0
  if [ -f "$OVERRIDE_FILE" ]; then
    OVERRIDE_UNTIL_EPOCH=0
    # shellcheck disable=SC1090
    source "$OVERRIDE_FILE"
    NOW_EPOCH_CHECK="$(date +%s)"
    if [ "\${OVERRIDE_UNTIL_EPOCH:-0}" -gt "$NOW_EPOCH_CHECK" ]; then
      OVERRIDE_ACTIVE=1
    fi
  fi

  NOW_HH=$((10#$(date +%H)))
  NOW_MM=$((10#$(date +%M)))
  NOW_MIN=$((NOW_HH * 60 + NOW_MM))

  CROSSES_MIDNIGHT=0
  if [ "$UNLOCK_MIN" -lt "$WARNING_MIN" ]; then
    CROSSES_MIDNIGHT=1
  fi

  if [ "$CROSSES_MIDNIGHT" -eq 1 ] && [ "$NOW_MIN" -lt "$UNLOCK_MIN" ]; then
    EFFECTIVE_WEEKDAY="$(date -v-1d +%w)"
    ADJUSTED_NOW_MIN=$((NOW_MIN + 1440))
  else
    EFFECTIVE_WEEKDAY="$(date +%w)"
    ADJUSTED_NOW_MIN="$NOW_MIN"
  fi

  IS_ACTIVE_NIGHT=0
  case ",$ACTIVE_DAYS," in
    *,"$EFFECTIVE_WEEKDAY",*) IS_ACTIVE_NIGHT=1 ;;
  esac

  NORM_LOCK="$LOCK_MIN"
  if [ "$NORM_LOCK" -lt "$WARNING_MIN" ]; then
    NORM_LOCK=$((NORM_LOCK + 1440))
  fi
  NORM_UNLOCK="$UNLOCK_MIN"
  if [ "$NORM_UNLOCK" -le "$WARNING_MIN" ]; then
    NORM_UNLOCK=$((NORM_UNLOCK + 1440))
  fi

  if [ "$OVERRIDE_ACTIVE" -eq 0 ] && [ "$IS_ACTIVE_NIGHT" -eq 1 ] && [ "$ADJUSTED_NOW_MIN" -ge "$NORM_LOCK" ] && [ "$ADJUSTED_NOW_MIN" -lt "$NORM_UNLOCK" ]; then
    SHOULD_BLOCK=1
  fi
fi

PREV_STATE=""
if [ -f "$STATE_MARKER" ]; then
  PREV_STATE="$(cat "$STATE_MARKER" 2>/dev/null || true)"
fi

if [ "$SHOULD_BLOCK" -eq 1 ]; then
  if [ "$PREV_STATE" != "blocked" ] || ! grep -qF "$MARKER_START" "$HOSTS_FILE"; then
    strip_block
    {
      echo "$MARKER_START"
      if [ "\${#BLOCKED_DOMAINS[@]}" -gt 0 ]; then
        for dom in "\${BLOCKED_DOMAINS[@]}"; do
          [ -z "$dom" ] && continue
          echo "0.0.0.0 $dom"
          echo ":: $dom"
          if [[ "$dom" != www.* && "$dom" != m.* && "$dom" == *.* && "$dom" != *.*.* ]]; then
            echo "0.0.0.0 www.$dom"
            echo ":: www.$dom"
          fi
        done
      fi
      echo "$MARKER_END"
    } >> "$HOSTS_FILE"
    echo "blocked" > "$STATE_MARKER"
    flush_dns
  fi
else
  if [ "$PREV_STATE" = "blocked" ] || grep -qF "$MARKER_START" "$HOSTS_FILE"; then
    strip_block
    echo "open" > "$STATE_MARKER"
    flush_dns
  fi
fi
EOF_DAEMON

    sudo mkdir -p /usr/local/libexec /Library/LaunchDaemons
    sudo install -m 755 "$TMP_DAEMON_SCRIPT" "$DAEMON_SCRIPT"
    rm -f "$TMP_DAEMON_SCRIPT"

    TMP_DAEMON_PLIST="$(mktemp)"
    cat > "$TMP_DAEMON_PLIST" <<EOF_DAEMON_PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$DAEMON_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$DAEMON_SCRIPT</string>
    <string>$CONFIG_FILE</string>
  </array>
  <key>StartInterval</key>
  <integer>30</integer>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
EOF_DAEMON_PLIST

    sudo install -m 644 "$TMP_DAEMON_PLIST" "$DAEMON_PLIST"
    rm -f "$TMP_DAEMON_PLIST"

    sudo launchctl bootout system "$DAEMON_PLIST" >/dev/null 2>&1 || sudo launchctl unload "$DAEMON_PLIST" >/dev/null 2>&1 || true
    if ! sudo launchctl bootstrap system "$DAEMON_PLIST" >/dev/null 2>&1; then
      sudo launchctl load -w "$DAEMON_PLIST"
    fi
    HOSTS_INSTALLED=1
  else
    echo "דילגנו על חסימת /etc/hosts. שומר הלילה של Safari, האפליקציות וההרדמה פעיל במלואו."
  fi
fi

cat > "$UNINSTALL_SCRIPT" <<'EOF_UNINSTALL'
#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="$HOME/.ready-for-tuesday"
CONFIG_FILE="$BASE_DIR/config.env"
OVERRIDE_APP="$HOME/Applications/שחרור שומר לילה.app"
AGENT_LABEL="com.readyfortuesday.nightguard"
AGENT_PLIST="$HOME/Library/LaunchAgents/$AGENT_LABEL.plist"
DAEMON_LABEL="com.readyfortuesday.hostsguard"
DAEMON_SCRIPT="/usr/local/libexec/ready-for-tuesday-hosts-guard.sh"
DAEMON_PLIST="/Library/LaunchDaemons/$DAEMON_LABEL.plist"

if [ -f "$CONFIG_FILE" ]; then
  EXISTING_SALT="$(grep -E '^OVERRIDE_SALT=' "$CONFIG_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d "'" || true)"
  EXISTING_HASH="$(grep -E '^OVERRIDE_HASH=' "$CONFIG_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- | tr -d "'" || true)"
  if [ -n "$EXISTING_HASH" ] && [ -n "$EXISTING_SALT" ]; then
    if [ -t 0 ]; then
      IFS= read -r -s -p "הזן סיסמת שותף להסרת שומר הלילה: " UNINSTALL_PW
      echo ""
    else
      UNINSTALL_PW="$(osascript -e 'on run' -e 'text returned of (display dialog "הזן סיסמת שותף להסרת שומר הלילה:" default answer "" with hidden answer with title "שומר לילה – מוכן לשלישי" buttons {"ביטול", "אישור"} default button "אישור" cancel button "ביטול")' -e 'end run' 2>/dev/null)" || exit 1
    fi
    ACTUAL_UNINSTALL_HASH="$(printf '%s:%s' "$EXISTING_SALT" "$UNINSTALL_PW" | /usr/bin/shasum -a 256 | awk '{print $1}')"
    if [ "$ACTUAL_UNINSTALL_HASH" != "$EXISTING_HASH" ]; then
      echo "שגיאה: סיסמת השותף שגויה. ההסרה בוטלה."
      exit 1
    fi
  fi
fi

USER_UID="$(id -u)"
launchctl bootout "gui/$USER_UID" "$AGENT_PLIST" >/dev/null 2>&1 || launchctl unload "$AGENT_PLIST" >/dev/null 2>&1 || true
rm -f "$AGENT_PLIST"

if [ -f "$DAEMON_PLIST" ] || [ -f "$DAEMON_SCRIPT" ] || grep -qF "# >>> READY-FOR-TUESDAY NIGHT GUARD >>>" /etc/hosts 2>/dev/null; then
  echo "מסיר רכיבי מערכת (/etc/hosts ו-LaunchDaemon)..."
  sudo launchctl bootout system "$DAEMON_PLIST" >/dev/null 2>&1 || sudo launchctl unload "$DAEMON_PLIST" >/dev/null 2>&1 || true
  sudo rm -f "$DAEMON_PLIST" "$DAEMON_SCRIPT" /var/run/ready-for-tuesday-hosts.state
  TMP_CLEAN="$(mktemp)"
  awk '
    $0 == "# >>> READY-FOR-TUESDAY NIGHT GUARD >>>" { skip=1; next }
    $0 == "# <<< READY-FOR-TUESDAY NIGHT GUARD <<<" { skip=0; next }
    !skip { print }
  ' /etc/hosts > "$TMP_CLEAN"
  sudo install -m 644 "$TMP_CLEAN" /etc/hosts
  rm -f "$TMP_CLEAN"
  sudo dscacheutil -flushcache >/dev/null 2>&1 || true
  sudo killall -HUP mDNSResponder >/dev/null 2>&1 || true
fi

rm -rf "$BASE_DIR" "$OVERRIDE_APP"
echo "שומר הלילה הוסר במלואו מה-Mac."
EOF_UNINSTALL
chmod 700 "$UNINSTALL_SCRIPT"

echo ""
echo "✓ שומר הלילה של 'מוכן לשלישי' הותקן בהצלחה!"
echo "  • התראת נחיתה: ${config.warning_time}"
echo "  • נעילת Safari ואפליקציות: ${config.lock_time}"
echo "  • הרדמת Mac אוטומטית: ${config.sleep_time} (כל ${repeatInterval} דק' עד ${config.unlock_time})"
if [ "$HOSTS_INSTALLED" -eq 1 ]; then
  echo "  • חסימת /etc/hosts ברמת המערכת: פעילה"
else
  echo "  • חסימת /etc/hosts ברמת המערכת: לא הופעלה (אפשר להריץ שוב ללא --no-sudo)"
fi
echo "  • שחרור חירום (ללא Terminal): אפליקציית 'שחרור שומר לילה' ב-Applications / Spotlight"
echo "  • שחרור חירום מטרמינל: bash $OVERRIDE_SCRIPT"
echo "  • להסרה מלאה בכל עת: bash $UNINSTALL_SCRIPT"
`;
}

export function downloadMacNightGuardInstaller(
  config: NightGuardSettings,
  appBaseUrl: string,
): void {
  const scriptContent = generateMacNightGuardInstaller(config, appBaseUrl);
  const blob = new Blob([scriptContent], {
    type: 'text/x-shellscript;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = MAC_INSTALLER_FILENAME;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
