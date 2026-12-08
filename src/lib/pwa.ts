"use client";

import { apiFetch } from "@/lib/client-utils";

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPwaStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    Boolean(nav.standalone)
  );
}

export function isPushSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function triggerVibration(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore when blocked by browser gesture policy
  }
}

export function stopVibration(): void {
  triggerVibration(0);
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return reg;
  } catch (err) {
    console.warn("SW registration skipped:", err);
    return null;
  }
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToWebPush(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isPushSupported()) {
    return {
      ok: false,
      error: "Ваш браузер не поддерживает Web Push. На iPhone добавьте сайт на главный экран через Safari (iOS 16.4+).",
    };
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      return {
        ok: false,
        error:
          perm === "denied"
            ? "Уведомления заблокированы в настройках браузера. Разрешите их для этого сайта."
            : "Разрешение на уведомления не выдано.",
      };
    }

    const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
    if (!reg) {
      return { ok: false, error: "Service Worker не удалось активировать" };
    }

    const vapidRes = await apiFetch("/api/push/vapid");
    const vapidData = await vapidRes.json().catch(() => null);
    if (!vapidRes.ok || !vapidData?.publicKey) {
      return { ok: false, error: "Не удалось получить VAPID-ключ сервера" };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey),
      });
    }

    const saveRes = await apiFetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });

    if (!saveRes.ok) {
      const err = await saveRes.json().catch(() => ({}));
      return { ok: false, error: err.error ?? "Не удалось сохранить подписку" };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Ошибка подключения Push-уведомлений",
    };
  }
}

export async function unsubscribeFromWebPush(): Promise<void> {
  try {
    const sub = await getCurrentPushSubscription();
    const endpoint = sub?.endpoint;
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
    await apiFetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export async function syncExistingPushSubscription(): Promise<void> {
  if (!isPushSupported()) return;
  if (Notification.permission !== "granted") return;
  try {
    const sub = await getCurrentPushSubscription();
    if (!sub) return;
    await apiFetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    }).catch(() => {});
  } catch {
    // ignore
  }
}
