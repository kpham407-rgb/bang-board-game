"use client";

import { useEffect, useRef, useState } from "react";
import { L, useLocale } from "@/lib/i18n";

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type StandaloneNav = Navigator & { standalone?: boolean };

export function FullscreenButton({ className }: { className?: string }) {
  const locale = useLocale();
  const [supported, setSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [iosTip, setIosTip] = useState(false);
  const tipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const doc = document as FullscreenDoc;
    const el = document.documentElement as FullscreenEl;
    const canFs = Boolean(
      (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
        (el.requestFullscreen || el.webkitRequestFullscreen),
    );
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as StandaloneNav).standalone === true;

    setSupported(canFs);
    setIsStandalone(standalone);
    setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));

    const onChange = () => {
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
      if (tipTimerRef.current !== null) {
        window.clearTimeout(tipTimerRef.current);
      }
    };
  }, []);

  if (isStandalone) return null;

  const toggleFullscreen = async () => {
    const doc = document as FullscreenDoc;
    const el = document.documentElement as FullscreenEl;

    if (!supported) {
      setIosTip(true);
      if (tipTimerRef.current !== null) {
        window.clearTimeout(tipTimerRef.current);
      }
      tipTimerRef.current = window.setTimeout(() => setIosTip(false), 4500);
      return;
    }

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn thao tác toàn màn hình
    }
  };

  const btnClass = className ? `tqs-fs-menu-btn ${className}` : "tqs-fs-menu-btn ghost";

  return (
    <>
      <button
        type="button"
        className={btnClass}
        onClick={toggleFullscreen}
        aria-label={
          isFullscreen
            ? L(locale, "Thoát toàn màn hình", "Exit fullscreen")
            : L(locale, "Toàn màn hình", "Fullscreen")
        }
      >
        {isFullscreen
          ? L(locale, "⤢ Thoát toàn màn hình", "⤢ Exit fullscreen")
          : L(locale, "⛶ Toàn màn hình", "⛶ Fullscreen")}
      </button>

      {iosTip && (
        <div
          style={{
            position: "fixed",
            top: "calc(42px + env(safe-area-inset-top, 0px))",
            left: "calc(8px + env(safe-area-inset-left, 0px))",
            maxWidth: 260,
            padding: "8px 10px",
            borderRadius: 8,
            background: "rgba(18, 13, 9, 0.96)",
            border: "1px solid rgba(224, 169, 85, 0.65)",
            color: "#f5ecdb",
            fontSize: "0.76rem",
            lineHeight: 1.35,
            zIndex: 1200,
            boxShadow: "0 10px 26px rgba(0,0,0,0.65)",
          }}
        >
          {L(
            locale,
            "Trên iPhone: bấm nút Chia sẻ → Thêm vào MH chính để mở kín màn hình.",
            "On iPhone: tap Share → Add to Home Screen for fullscreen play.",
          )}
        </div>
      )}
    </>
  );
}
