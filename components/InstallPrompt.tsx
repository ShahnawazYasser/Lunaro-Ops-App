"use client";

import { useCallback, useEffect, useState } from "react";
import { defer } from "@/lib/defer";
import Button from "./Button";

// "Install Lunaro Ops on this phone" (Chunk 17a).
// Android/desktop Chrome fire `beforeinstallprompt`; we hold on to it and show
// our own card with an Install button. iPhone Safari has no such event, so it
// gets the Share → Add to Home Screen steps instead. Nothing shows once the
// app is already running installed, or for 30 days after "Not now".

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "lunaro:install-dismissed-at";
const DISMISS_DAYS = 30;

function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

function isIos(): boolean {
  const ua = window.navigator.userAgent;
  // iPadOS reports itself as a Mac but has touch.
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1);
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export interface InstallState {
  /** The app can be installed here (Chrome event held, or iPhone Safari). */
  available: boolean;
  /** Show the card (available and not dismissed lately). */
  showCard: boolean;
  /** iPhone: show the Share steps instead of an Install button. */
  ios: boolean;
  /** iPhone steps opened from the nav row. */
  stepsOpen: boolean;
  install: () => void;
  dismiss: () => void;
  closeSteps: () => void;
}

export function useInstallPrompt(): InstallState {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [installed, setInstalled] = useState(true);
  const [stepsOpen, setStepsOpen] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const cancel = defer(() => {
      setInstalled(isStandalone());
      setIos(isIos());
      setDismissed(recentlyDismissed());
    });
    return () => {
      cancel();
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const available = !installed && (deferred !== null || ios);

  const dismiss = useCallback(() => {
    setDismissed(true);
    setStepsOpen(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Storage blocked: the card just comes back next visit.
    }
  }, []);

  const install = useCallback(() => {
    if (deferred) {
      const ev = deferred;
      setDeferred(null); // the event can only be used once
      void ev.prompt().then(() => ev.userChoice).then((choice) => {
        if (choice.outcome === "accepted") setInstalled(true);
      }).catch(() => {});
      return;
    }
    if (ios) setStepsOpen(true);
  }, [deferred, ios]);

  return {
    available,
    showCard: available && !dismissed,
    ios,
    stepsOpen,
    install,
    dismiss,
    closeSteps: () => setStepsOpen(false),
  };
}

const ShareIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline align-[-3px]">
    <path d="M12 3v12M8 7l4-4 4 4" />
    <path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
  </svg>
);

export default function InstallCard({ state }: { state: InstallState }) {
  const open = state.showCard || state.stepsOpen;
  if (!open) return null;
  const iosSteps = state.ios;

  return (
    <div
      role="dialog"
      aria-label="Install Lunaro Ops"
      className="glass fixed inset-x-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-30 rounded-[20px] p-4 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[360px]"
    >
      <div className="flex items-start gap-3">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xl font-bold text-bg-deep"
          style={{ background: "var(--gradient-gold)" }}
          aria-hidden="true"
        >
          L
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Install Lunaro Ops on this phone</p>
          {iosSteps ? (
            <p className="mt-1 text-xs text-text-muted">
              Tap Share <ShareIcon />, then Add to Home Screen.
            </p>
          ) : (
            <p className="mt-1 text-xs text-text-muted">Opens full screen from your home screen, like a normal app.</p>
          )}
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" className="min-h-[44px]" onClick={state.stepsOpen && !state.showCard ? state.closeSteps : state.dismiss}>
          {iosSteps ? "Got it" : "Not now"}
        </Button>
        {!iosSteps && (
          <Button className="min-h-[44px]" onClick={state.install}>
            Install
          </Button>
        )}
      </div>
    </div>
  );
}
