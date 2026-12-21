/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

const DEFAULT_NOTIFICATION_TITLE = 'זמן הפוקוס הסתיים!';

const rawBaseUrl = import.meta.env.BASE_URL || '/';
const normalizedBaseUrl = rawBaseUrl.endsWith('/')
  ? rawBaseUrl
  : `${rawBaseUrl}/`;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(
    createHandlerBoundToURL(`${normalizedBaseUrl}index.html`),
    {
      denylist: [/\/privacy\.html$/],
    },
  ),
);

interface PushNotificationPayload {
  title?: unknown;
  body?: unknown;
  tag?: unknown;
  url?: unknown;
}

function parsePushPayload(data: PushMessageData | null): {
  title: string;
  body: string;
  tag: string;
  url: string;
} {
  let parsed: PushNotificationPayload | null = null;
  if (data) {
    try {
      const json = data.json() as unknown;
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        parsed = json as PushNotificationPayload;
      }
    } catch {
      // Fall back to safe defaults when payload is empty or malformed JSON
    }
  }

  const title =
    typeof parsed?.title === 'string' && parsed.title.trim().length > 0
      ? parsed.title.trim()
      : DEFAULT_NOTIFICATION_TITLE;
  const body = typeof parsed?.body === 'string' ? parsed.body : '';
  const tag =
    typeof parsed?.tag === 'string' && parsed.tag.trim().length > 0
      ? parsed.tag.trim()
      : 'rft-focus-done';
  const url =
    typeof parsed?.url === 'string' && parsed.url.trim().length > 0
      ? parsed.url.trim()
      : './';

  return { title, body, tag, url };
}

function resolveNotificationTargetUrl(rawUrl: unknown): string {
  const scope = self.registration.scope;
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return scope;
  }
  try {
    const resolved = new URL(rawUrl, scope);
    if (resolved.origin !== self.location.origin) {
      return scope;
    }
    return resolved.href;
  } catch {
    return scope;
  }
}

self.addEventListener('push', (event) => {
  const { title, body, tag, url } = parsePushPayload(event.data);
  const icon = `${normalizedBaseUrl}icons/icon-192.png`;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon,
      badge: icon,
      dir: 'rtl',
      lang: 'he',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notificationData = event.notification.data as
    | { url?: unknown }
    | undefined;
  const targetUrl = resolveNotificationTargetUrl(notificationData?.url);
  const hasExplicitUrl =
    typeof notificationData?.url === 'string' &&
    notificationData.url.trim().length > 0;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const matchingClient =
        windowClients.find((client) =>
          client.url.startsWith(self.registration.scope),
        ) ?? windowClients[0];

      if (matchingClient) {
        await matchingClient.focus();
        if (hasExplicitUrl) {
          try {
            if (
              matchingClient.url !== targetUrl &&
              typeof matchingClient.navigate === 'function'
            ) {
              await matchingClient.navigate(targetUrl);
            } else {
              matchingClient.postMessage({
                type: 'NOTIFICATION_CLICK',
                url: targetUrl,
              });
            }
          } catch {
            matchingClient.postMessage({
              type: 'NOTIFICATION_CLICK',
              url: targetUrl,
            });
          }
        }
        return;
      }

      if (typeof self.clients.openWindow === 'function') {
        await self.clients.openWindow(targetUrl);
      }
    })(),
  );
});
