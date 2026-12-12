"use client";

import { useEffect, useState } from "react";
import Toast, { type ToastState } from "./Toast";

// Registered only in production — running it in dev would cache
// fast-changing dev-server chunks and fight with hot reload.
// When a newer service worker takes over a page that already had one, the
// phone has just picked up a new version of the app: say so briefly.
export default function ServiceWorkerRegister() {
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const hadController = navigator.serviceWorker.controller !== null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const onChange = () => {
      if (!hadController) return; // first install, not an update
      setToast({ type: "success", message: "Updated to the latest version" });
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setToast(null), 4000);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal: the app works fully without the service worker,
      // it just loses the fast-repeat-load benefit.
    });

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  return <Toast toast={toast} />;
}
