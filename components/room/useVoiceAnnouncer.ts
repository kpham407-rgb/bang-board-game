"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LogEntry, PlayerView } from "@/lib/types";
import { roleLabel, useLocale } from "@/lib/i18n";

const STORAGE_KEY = "bang-tts-prefs-v1";

type TtsPrefs = {
  enabled: boolean;
  rate: number;
  onlyMine: boolean;
};

const DEFAULT_PREFS: TtsPrefs = {
  enabled: false,
  rate: 1.1,
  onlyMine: false,
};

function savePrefs(p: TtsPrefs) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

function cleanCardName(name?: string): string {
  if (!name) return "";
  return name.replace(/[!?]+/g, "").trim();
}

function formatLogSpeech(
  entry: LogEntry,
  youName: string,
  locale: "vi" | "en",
  onlyMine: boolean,
): { text: string; priority: boolean } | null {
  const vi = locale === "vi";
  const isMe = (n?: string) => !!n && n === youName;
  const who = (n?: string) => {
    if (!n) return "";
    if (n === youName) return vi ? "bạn" : "you";
    return n;
  };

  const a = entry.a;
  const b = entry.b;
  const card = cleanCardName(entry.card);
  const n = entry.n ?? 1;
  const involvesMe = isMe(a) || isMe(b);

  if (onlyMine && !involvesMe && entry.kind !== "death" && entry.kind !== "event") {
    return null;
  }

  switch (entry.kind) {
    case "turn":
      if (!a) return null;
      return {
        text: vi ? `Đến lượt ${who(a)}` : `${who(a)}'s turn`,
        priority: isMe(a),
      };
    case "play":
      if (!a || !card) return null;
      if (vi) {
        return {
          text: `${who(a)} đánh ${card}${b ? ` vào ${who(b)}` : ""}`,
          priority: isMe(b),
        };
      }
      return {
        text: `${who(a)} played ${card}${b ? ` on ${who(b)}` : ""}`,
        priority: isMe(b),
      };
    case "hit":
      if (!a && !b) return null;
      return {
        text: vi ? `${who(b || a)} mất ${n} máu` : `${who(b || a)} lost ${n} HP`,
        priority: isMe(b || a),
      };
    case "heal":
      if (!a) return null;
      return {
        text: vi ? `${who(a)} hồi ${n} máu` : `${who(a)} healed ${n} HP`,
        priority: false,
      };
    case "draw":
      if (!a) return null;
      if (onlyMine && !isMe(a)) return null;
      return {
        text: vi ? `${who(a)} rút ${n} lá` : `${who(a)} drew ${n}`,
        priority: false,
      };
    case "discard":
      if (!a) return null;
      if (onlyMine) return null;
      return {
        text: vi ? `${who(a)} bỏ ${n} lá` : `${who(a)} discarded ${n}`,
        priority: false,
      };
    case "react":
      if (!a) return null;
      return {
        text: vi
          ? `${who(a)} đỡ bằng ${card || "bài phản ứng"}`
          : `${who(a)} reacted with ${card || "a card"}`,
        priority: false,
      };
    case "death": {
      if (!a) return null;
      const roleText = entry.role ? roleLabel(locale, entry.role) : "";
      return {
        text: vi
          ? `${who(a)} bị loại${roleText ? `, là ${roleText}` : ""}`
          : `${who(a)} was eliminated${roleText ? `, ${roleText}` : ""}`,
        priority: true,
      };
    }
    case "check":
      if (!card) return null;
      if (onlyMine) return null;
      return {
        text: vi
          ? `Lật bài ${entry.checkKind || ""}: ${card}`
          : `Draw check ${entry.checkKind || ""}: ${card}`,
        priority: false,
      };
    case "ghost":
      if (!a) return null;
      return {
        text: vi ? `${who(a)} đứng dậy lượt ma` : `${who(a)} rises as a ghost`,
        priority: true,
      };
    case "surrender":
      if (!a) return null;
      return {
        text: vi ? `${who(a)} đầu hàng` : `${who(a)} surrendered`,
        priority: true,
      };
    case "event":
      if (!entry.event) return null;
      return {
        text: vi ? `Sự kiện mới: ${entry.event}` : `New event: ${entry.event}`,
        priority: true,
      };
    default:
      return null;
  }
}

export function useVoiceAnnouncer(view: PlayerView) {
  const locale = useLocale();
  const [supported, setSupported] = useState(false);
  const [prefs, setPrefs] = useState<TtsPrefs>(DEFAULT_PREFS);
  const [hasViVoice, setHasViVoice] = useState(true);

  const lastLenRef = useRef<number | null>(null);
  const lastSigRef = useRef("");
  const prevPendingRef = useRef(false);
  const prevPhaseRef = useRef(view.phase);

  useEffect(() => {
    const ok = typeof window !== "undefined" && "speechSynthesis" in window;
    setSupported(ok);
    if (!ok) return;

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TtsPrefs>;
        setPrefs({
          enabled: parsed.enabled === true,
          rate: typeof parsed.rate === "number" ? parsed.rate : DEFAULT_PREFS.rate,
          onlyMine: parsed.onlyMine === true,
        });
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage
    }

    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        setHasViVoice(voices.some((v) => v.lang.toLowerCase().startsWith("vi")));
      }
    };
    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  const speak = useCallback(
    (text: string, priority = false) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const synth = window.speechSynthesis;
      if (priority) {
        synth.cancel();
      } else if (synth.pending) {
        // Giữ hàng đợi ngắn để không đọc dồn sau nhiều hành động liên tiếp
        return;
      }
      const utter = new SpeechSynthesisUtterance(text);
      const langPrefix = locale === "vi" ? "vi" : "en";
      utter.lang = langPrefix === "vi" ? "vi-VN" : "en-US";
      utter.rate = prefs.rate;
      const voices = synth.getVoices();
      const match =
        voices.find((v) => v.lang.toLowerCase() === (langPrefix === "vi" ? "vi-vn" : "en-us")) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
      if (match) utter.voice = match;
      synth.speak(utter);
    },
    [locale, prefs.rate],
  );

  const updatePrefs = useCallback(
    (patch: Partial<TtsPrefs>) => {
      setPrefs((cur) => {
        const next = { ...cur, ...patch };
        savePrefs(next);
        if (patch.enabled === false && typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
        return next;
      });
    },
    [],
  );

  const toggleEnabled = useCallback(() => {
    const next = !prefs.enabled;
    lastLenRef.current = view.log.length;
    lastSigRef.current = view.log.length > 0 ? JSON.stringify(view.log[view.log.length - 1]) : "";
    updatePrefs({ enabled: next });
    if (next) {
      // Phát ngay trong thao tác bấm để mở khóa âm thanh trên Safari/iOS
      speak(locale === "vi" ? "Đã bật giọng đọc" : "Announcer enabled", true);
    }
  }, [locale, prefs.enabled, speak, updatePrefs, view.log]);

  const testVoice = useCallback(() => {
    speak(
      locale === "vi" ? "Thử giọng đọc. Đến lượt bạn." : "Voice test. It is your turn.",
      true,
    );
  }, [locale, speak]);

  useEffect(() => {
    const log = view.log;
    const len = log.length;
    const tailSig = len > 0 ? JSON.stringify(log[len - 1]) : "";

    if (!supported || !prefs.enabled || lastLenRef.current === null) {
      lastLenRef.current = len;
      lastSigRef.current = tailSig;
      return;
    }

    let fresh: LogEntry[] = [];
    if (len > lastLenRef.current) {
      const start = Math.max(lastLenRef.current, len - 2);
      fresh = log.slice(start);
    } else if (len === lastLenRef.current && len > 0 && tailSig !== lastSigRef.current) {
      fresh = [log[len - 1]];
    }

    lastLenRef.current = len;
    lastSigRef.current = tailSig;

    for (const entry of fresh) {
      const line = formatLogSpeech(entry, view.you.name, locale, prefs.onlyMine);
      if (line) speak(line.text, line.priority);
    }
  }, [locale, prefs.enabled, prefs.onlyMine, speak, supported, view.log, view.you.name]);

  useEffect(() => {
    const mustReact = !!view.pending?.youMustRespond;
    if (supported && prefs.enabled && mustReact && !prevPendingRef.current) {
      speak(locale === "vi" ? "Đến lượt bạn phản ứng" : "Your turn to respond", true);
    }
    prevPendingRef.current = mustReact;
  }, [locale, prefs.enabled, speak, supported, view.pending?.youMustRespond]);

  useEffect(() => {
    if (supported && prefs.enabled && view.phase === "result" && prevPhaseRef.current !== "result") {
      speak(locale === "vi" ? "Ván đấu đã kết thúc" : "The game is over", true);
    }
    prevPhaseRef.current = view.phase;
  }, [locale, prefs.enabled, speak, supported, view.phase]);

  return {
    supported,
    hasViVoice,
    enabled: prefs.enabled,
    rate: prefs.rate,
    onlyMine: prefs.onlyMine,
    toggleEnabled,
    setRate: (rate: number) => updatePrefs({ rate }),
    setOnlyMine: (onlyMine: boolean) => updatePrefs({ onlyMine }),
    testVoice,
  };
}
