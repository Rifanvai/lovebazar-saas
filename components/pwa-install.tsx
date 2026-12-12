"use client";

import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "lb:install-dismissed-at";
const DISMISS_DAYS = 14;

/** Registers the service worker and shows a subtle, dismissible
 *  "Install App" banner on mobile when the browser offers installation. */
export default function PwaInstall() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* offline support is best-effort */
      });
    }
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (at && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000) return;
    } catch {
      /* storage unavailable: still offer install */
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => setVisible(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!visible || !deferred) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setVisible(false);
    setDeferred(null);
    if (choice?.outcome !== "accepted") dismiss();
  };

  return (
    <div
      className="fixed inset-x-3 bottom-[66px] z-[90] mx-auto flex max-w-[440px] items-center gap-3 rounded-2xl bg-white p-3 shadow-2xl ring-1 ring-black/10 sm:inset-x-auto sm:right-4 sm:bottom-4"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
      role="dialog"
      aria-label="Install Love Bazar app"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon.svg" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold leading-tight text-gray-900">Love Bazar App</p>
        <p className="text-[11px] leading-tight text-gray-500">
          Home screen-e app hishebe boshan — fast khulbe.
        </p>
      </div>
      <button
        onClick={install}
        className="shrink-0 rounded-lg px-3.5 py-2 text-[12px] font-bold text-white"
        style={{ backgroundColor: "#F85606" }}
      >
        Install App
      </button>
      <button
        onClick={dismiss}
        aria-label="Dismiss install banner"
        className="shrink-0 px-1 text-[16px] leading-none text-gray-400"
      >
        ×
      </button>
    </div>
  );
}
