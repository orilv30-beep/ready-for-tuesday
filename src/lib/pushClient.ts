import {
  getBrowserNotificationPermission,
  type BrowserNotificationPermission,
} from './notificationEngine';

const DEFAULT_FETCH_TIMEOUT_MS = 8_000;
const SW_READY_TIMEOUT_MS = 5_000;
const TEST_PUSH_DELAY_MS = 10_000;

export interface PushScheduleRequest {
  jobKey: string;
  fireAtMs: number;
  title: string;
  body: string;
  tag: string;
  url: string;
}

export interface PushActionResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

export interface PushSubscribeResult extends PushActionResult {
  subscription?: PushSubscription;
}

export interface PushClientOptions {
  workerUrl?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export function getPushWorkerUrl(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_PUSH_WORKER_URL as string | undefined)
      : undefined;
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.trim().replace(/\/+$/, '');
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getPushPermissionState(): BrowserNotificationPermission {
  if (!isPushSupported()) {
    return 'unsupported';
  }
  return getBrowserNotificationPermission();
}

export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const cleaned = base64String.trim().replace(/=+$/g, '');
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options?: PushClientOptions,
): Promise<Response> {
  const doFetch = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await doFetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timerId);
  }
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isPushSupported()) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) {
      return null;
    }
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), SW_READY_TIMEOUT_MS);
    });
    const ready = await Promise.race([readyPromise, timeoutPromise]);
    return ready ?? existing;
  } catch {
    return null;
  }
}

function serializeSubscription(subscription: PushSubscription): {
  endpoint: string;
  keys: { p256dh: string; auth: string };
} | null {
  try {
    const json = subscription.toJSON();
    const endpoint = json.endpoint ?? subscription.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (
      typeof endpoint !== 'string' ||
      !endpoint ||
      typeof p256dh !== 'string' ||
      !p256dh ||
      typeof auth !== 'string' ||
      !auth
    ) {
      return null;
    }
    return {
      endpoint,
      keys: { p256dh, auth },
    };
  } catch {
    return null;
  }
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  try {
    const registration = await getReadyServiceWorkerRegistration();
    if (!registration || !registration.pushManager) {
      return null;
    }
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToPush(
  options?: PushClientOptions,
): Promise<PushSubscribeResult> {
  const workerUrl = (options?.workerUrl ?? getPushWorkerUrl()).replace(
    /\/+$/,
    '',
  );
  if (!workerUrl) {
    return { ok: false, error: 'שירות ההתראות עדיין לא הופעל.' };
  }
  if (!isPushSupported()) {
    return { ok: false, error: 'הדפדפן הנוכחי אינו תומך בהתראות פוש.' };
  }

  try {
    let permission = getPushPermissionState();
    if (permission === 'default') {
      permission = await window.Notification.requestPermission();
    }
    if (permission === 'denied') {
      return {
        ok: false,
        error:
          'ההרשאה להתראות נחסמה בדפדפן. יש לאפשר התראות בהגדרות האתר ולנסות שוב.',
      };
    }
    if (permission !== 'granted') {
      return { ok: false, error: 'לא אושרה הרשאת התראות.' };
    }

    const configResponse = await fetchWithTimeout(
      `${workerUrl}/config`,
      { method: 'GET' },
      options,
    );
    if (!configResponse.ok) {
      return {
        ok: false,
        error: 'לא ניתן היה לטעון את הגדרות שירות ההתראות.',
      };
    }
    const configData = (await configResponse.json()) as {
      publicKey?: unknown;
    };
    if (
      typeof configData.publicKey !== 'string' ||
      configData.publicKey.trim().length === 0
    ) {
      return { ok: false, error: 'מפתח ההתראות של השרת חסר או לא תקין.' };
    }

    const registration = await getReadyServiceWorkerRegistration();
    if (!registration || !registration.pushManager) {
      return {
        ok: false,
        error:
          'ה-Service Worker עדיין לא פעיל. נסה לרענן את האפליקציה ולהפעיל שוב.',
      };
    }

    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      return { ok: true, subscription: existing };
    }

    const applicationServerKey = urlBase64ToUint8Array(configData.publicKey);
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    });
    return { ok: true, subscription };
  } catch {
    return {
      ok: false,
      error: 'הפעלת התראות הפוש נכשלה. בדוק חיבור לרשת ונסה שוב.',
    };
  }
}

export async function unsubscribeFromPush(): Promise<PushActionResult> {
  try {
    const subscription = await getCurrentSubscription();
    if (!subscription) {
      return { ok: true };
    }
    const unsubscribed = await subscription.unsubscribe();
    return unsubscribed
      ? { ok: true }
      : { ok: false, error: 'לא ניתן היה לכבות את המנוי להתראות.' };
  } catch {
    return { ok: false, error: 'כיבוי התראות הפוש נכשל.' };
  }
}

export async function schedulePush(
  request: PushScheduleRequest,
  options?: PushClientOptions,
): Promise<PushActionResult> {
  const workerUrl = (options?.workerUrl ?? getPushWorkerUrl()).replace(
    /\/+$/,
    '',
  );
  if (!workerUrl || !isPushSupported()) {
    return { ok: false, skipped: true };
  }

  try {
    const subscription = await getCurrentSubscription();
    if (!subscription) {
      return { ok: false, skipped: true };
    }
    const serialized = serializeSubscription(subscription);
    if (!serialized) {
      return { ok: false, error: 'פרטי מנוי ההתראות אינם תקינים.' };
    }

    const response = await fetchWithTimeout(
      `${workerUrl}/schedule`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: serialized,
          jobKey: request.jobKey,
          fireAtMs: Math.floor(request.fireAtMs),
          title: request.title,
          body: request.body,
          tag: request.tag,
          url: request.url,
        }),
      },
      options,
    );

    if (!response.ok) {
      return { ok: false, error: 'תזמון התראת הפוש נדחה על ידי השרת.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'לא ניתן היה לתזמן את התראת הפוש.' };
  }
}

export async function cancelPush(
  jobKey: string,
  options?: PushClientOptions,
): Promise<PushActionResult> {
  const workerUrl = (options?.workerUrl ?? getPushWorkerUrl()).replace(
    /\/+$/,
    '',
  );
  if (!workerUrl || !isPushSupported()) {
    return { ok: false, skipped: true };
  }

  try {
    const subscription = await getCurrentSubscription();
    if (!subscription) {
      return { ok: false, skipped: true };
    }

    const response = await fetchWithTimeout(
      `${workerUrl}/cancel`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          jobKey,
        }),
      },
      options,
    );

    if (!response.ok) {
      return { ok: false, error: 'ביטול התראת הפוש נכשל.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'לא ניתן היה לבטל את התראת הפוש.' };
  }
}

export async function sendTestPush(
  options?: PushClientOptions,
): Promise<PushActionResult> {
  return schedulePush(
    {
      jobKey: 'test:ping',
      fireAtMs: Date.now() + TEST_PUSH_DELAY_MS,
      title: 'בדיקת התראת פוש — מוכן לשלישי',
      body: 'ההתראה פועלת גם כשהמסך נעול (תגיע בתוך כדקה).',
      tag: 'rft-push-test',
      url: './',
    },
    options,
  );
}
