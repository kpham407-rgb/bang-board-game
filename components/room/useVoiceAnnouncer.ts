"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LogEntry, PlayerView } from "@/lib/types";
import { roleLabel } from "@/lib/i18n";
import { viCardName, viCheckKind } from "@/lib/cardVi";

const STORAGE_KEY = "bang-tts-prefs-v1";

type TtsPrefs = {
  enabled: boolean;
  rate: number;
  onlyMine: boolean;
  voiceURI: string;
};

type VoiceList = SpeechSynthesisVoice[];
type NumberOrNull = number | null;

const DEFAULT_PREFS: TtsPrefs = {
  enabled: false,
  rate: 1.05,
  onlyMine: false,
  voiceURI: "",
};

function savePrefs(p: TtsPrefs) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

function normLang(lang: string): string {
  return (lang || "").replace(/_/g, "-").toLowerCase();
}

function isViVoice(v: SpeechSynthesisVoice): boolean {
  return normLang(v.lang).startsWith("vi");
}

function voiceScore(v: SpeechSynthesisVoice): number {
  const name = (v.name || "").toLowerCase();
  let score = isViVoice(v) ? 100 : 0;
  if (name.includes("natural") || name.includes("neural")) score += 40;
  if (name.includes("hoaimy") || name.includes("namminh")) score += 30;
  if (name.includes("google")) score += 20;
  if (name.includes("online")) score += 10;
  if (name.includes("linh")) score += 10;
  return score;
}

function pickBestViVoice(voices: VoiceList, preferredURI: string): SpeechSynthesisVoice | null {
  if (preferredURI) {
    const chosen = voices.find((v) => v.voiceURI === preferredURI);
    if (chosen) return chosen;
  }
  const viVoices = voices.filter(isViVoice);
  if (viVoices.length === 0) return null;
  viVoices.sort((a, b) => voiceScore(b) - voiceScore(a));
  return viVoices[0];
}

function speechCardName(raw?: string): string {
  if (!raw) return "";
  const translated = viCardName(raw);
  return translated
    .replace(/\([^)]*\)/g, "")
    .replace(/[!?]+/g, "")
    .trim();
}

function formatLogSpeech(
  entry: LogEntry,
  youName: string,
  onlyMine: boolean,
): { text: string; priority: boolean } | null {
  const isMe = (n?: string) => !!n && n === youName;
  const who = (n?: string) => {
    if (!n) return "";
    return n === youName ? "bạn" : n;
  };

  const a = entry.a;
  const b = entry.b;
  const card = speechCardName(entry.card);
  const n = entry.n ?? 1;
  const involvesMe = isMe(a) || isMe(b);

  if (onlyMine && !involvesMe && entry.kind !== "death" && entry.kind !== "event") {
    return null;
  }

  switch (entry.kind) {
    case "turn":
      if (!a) return null;
      return {
        text: `Đến lượt ${who(a)}`,
        priority: isMe(a),
      };
    case "play":
      if (!a || !card) return null;
      return {
        text: `${who(a)} đánh ${card}${b ? ` vào ${who(b)}` : ""}`,
        priority: isMe(b),
      };
    case "hit":
      if (!a && !b) return null;
      return {
        text: `${who(b || a)} mất ${n} máu`,
        priority: isMe(b || a),
      };
    case "heal":
      if (!a) return null;
      return {
        text: `${who(a)} hồi ${n} máu`,
        priority: false,
      };
    case "draw":
      if (!a) return null;
      if (onlyMine && !isMe(a)) return null;
      return {
        text: `${who(a)} rút ${n} lá`,
        priority: false,
      };
    case "discard":
      if (!a || onlyMine) return null;
      return {
        text: `${who(a)} bỏ ${n} lá`,
        priority: false,
      };
    case "react":
      if (!a) return null;
      return {
        text: `${who(a)} đỡ bằng ${card || "bài phản ứng"}`,
        priority: false,
      };
    case "death": {
      if (!a) return null;
      const roleText = entry.role ? roleLabel("vi", entry.role) : "";
      return {
        text: `${who(a)} bị loại${roleText ? `, là ${roleText}` : ""}`,
        priority: true,
      };
    }
    case "check": {
      if (!card || onlyMine) return null;
      const kindText = viCheckKind(entry.checkKind);
      return {
        text: `Lật bài${kindText ? ` ${kindText}` : ""}: ${card}`,
        priority: false,
      };
    }
    case "ghost":
      if (!a) return null;
      return {
        text: `${who(a)} đứng dậy lượt ma`,
        priority: true,
      };
    case "surrender":
      if (!a) return null;
      return {
        text: `${who(a)} đầu hàng`,
        priority: true,
      };
    case "event":
      if (!entry.event) return null;
      return {
        text: `Sự kiện mới: ${entry.event}`,
        priority: true,
      };
    default:
      return null;
  }
}

export function useVoiceAnnouncer(view: PlayerView) {
  const [supported, setSupported] = useState(false);
  const [prefs, setPrefs] = useState<TtsPrefs>(DEFAULT_PREFS);
  const [voices, setVoices] = useState<VoiceList>([]);
  const [viVoices, setViVoices] = useState<VoiceList>([]);
  const [hasViVoice, setHasViVoice] = useState(true);

  const lastLenRef = useRef<NumberOrNull>(null);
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
          voiceURI: typeof parsed.voiceURI === "string" ? parsed.voiceURI : "",
        });
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage
    }

    const updateVoices = () => {
      const all = window.speechSynthesis.getVoices();
      if (all.length === 0) return;
      const viList = all.filter(isViVoice).sort((a, b) => voiceScore(b) - voiceScore(a));
      setVoices(all);
      setViVoices(viList);
      setHasViVoice(viList.length > 0);
    };

    updateVoices();
    const retry = window.setTimeout(updateVoices, 600);
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.clearTimeout(retry);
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
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "vi-VN";
      utter.rate = prefs.rate;

      const all = synth.getVoices();
      const match = pickBestViVoice(all, prefs.voiceURI);
      if (match) {
        utter.voice = match;
        utter.lang = match.lang || "vi-VN";
      }

      synth.speak(utter);
    },
    [prefs.rate, prefs.voiceURI],
  );

  const updatePrefs = useCallback((patch: Partial<TtsPrefs>) => {
    setPrefs((cur) => {
      const next = { ...cur, ...patch };
      savePrefs(next);
      if (patch.enabled === false && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  }, []);

  const toggleEnabled = useCallback(() => {
    const next = !prefs.enabled;
    lastLenRef.current = view.log.length;
    lastSigRef.current = view.log.length > 0 ? JSON.stringify(view.log[view.log.length - 1]) : "";
    updatePrefs({ enabled: next });
    if (next) {
      speak("Đã bật giọng đọc tiếng Việt", true);
    }
  }, [prefs.enabled, speak, updatePrefs, view.log]);

  const testVoice = useCallback(() => {
    speak("Thử giọng đọc tiếng Việt. Bot một đánh Bắn vào bạn.", true);
  }, [speak]);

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
      const line = formatLogSpeech(entry, view.you.name, prefs.onlyMine);
      if (line) speak(line.text, line.priority);
    }
  }, [prefs.enabled, prefs.onlyMine, speak, supported, view.log, view.you.name]);

  useEffect(() => {
    const mustReact = !!view.pending?.youMustRespond;
    if (supported && prefs.enabled && mustReact && !prevPendingRef.current) {
      speak("Đến lượt bạn phản ứng", true);
    }
    prevPendingRef.current = mustReact;
  }, [prefs.enabled, speak, supported, view.pending?.youMustRespond]);

  useEffect(() => {
    if (supported && prefs.enabled && view.phase === "result" && prevPhaseRef.current !== "result") {
      speak("Ván đấu đã kết thúc", true);
    }
    prevPhaseRef.current = view.phase;
  }, [prefs.enabled, speak, supported, view.phase]);

  return {
    supported,
    hasViVoice,
    voices,
    viVoices,
    voiceURI: prefs.voiceURI,
    enabled: prefs.enabled,
    rate: prefs.rate,
    onlyMine: prefs.onlyMine,
    toggleEnabled,
    setRate: (rate: number) => updatePrefs({ rate }),
    setOnlyMine: (onlyMine: boolean) => updatePrefs({ onlyMine }),
    setVoiceURI: (voiceURI: string) => updatePrefs({ voiceURI }),
    testVoice,
  };
}
