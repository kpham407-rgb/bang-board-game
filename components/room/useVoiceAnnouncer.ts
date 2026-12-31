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
type StringOrNull = string | null;
type AudioOrNull = HTMLAudioElement | null;
type ServerSpeakFn = (text: string, priority: boolean) => void;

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

  const audioRef = useRef<AudioOrNull>(null);
  const playSeqRef = useRef(0);
  const isPlayingRef = useRef(false);
  const queuedRef = useRef<StringOrNull>(null);
  const rateRef = useRef(DEFAULT_PREFS.rate);
  const voiceURIRef = useRef("");
  const startServerRef = useRef<ServerSpeakFn>(() => {});

  const lastLenRef = useRef<NumberOrNull>(null);
  const lastSigRef = useRef("");
  const prevPendingRef = useRef(false);
  const prevPhaseRef = useRef(view.phase);

  rateRef.current = prefs.rate;
  voiceURIRef.current = prefs.voiceURI;

  const ensureAudio = useCallback((): AudioOrNull => {
    if (typeof window === "undefined" || typeof Audio === "undefined") return null;
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = "auto";
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const stopAll = useCallback(() => {
    playSeqRef.current += 1;
    isPlayingRef.current = false;
    queuedRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.onerror = null;
      audio.onended = null;
      audio.onloadedmetadata = null;
      audio.pause();
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      (typeof Audio !== "undefined" || "speechSynthesis" in window);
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

    if (!("speechSynthesis" in window)) {
      return () => stopAll();
    }

    const updateVoices = () => {
      const all = window.speechSynthesis.getVoices();
      if (all.length === 0) return;
      const viList = all.filter(isViVoice).sort((a, b) => voiceScore(b) - voiceScore(a));
      setVoices(all);
      setViVoices(viList);
      setHasViVoice(true);
    };

    updateVoices();
    const retry = window.setTimeout(updateVoices, 600);
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.clearTimeout(retry);
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
      stopAll();
    };
  }, [stopAll]);

  const speakBrowser = useCallback((text: string, priority = false) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    if (priority) {
      synth.cancel();
    } else if (synth.pending) {
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "vi-VN";
    utter.rate = rateRef.current;

    const all = synth.getVoices();
    const match = pickBestViVoice(all, voiceURIRef.current);
    if (match) {
      utter.voice = match;
      utter.lang = match.lang || "vi-VN";
    }
    synth.speak(utter);
  }, []);

  const speak = useCallback(
    (text: string, priority = false) => {
      const audio = ensureAudio();
      if (!audio) {
        speakBrowser(text, priority);
        return;
      }

      if (!priority && isPlayingRef.current) {
        queuedRef.current = text;
        return;
      }

      const seq = ++playSeqRef.current;
      if (priority) {
        queuedRef.current = null;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
      }

      audio.onerror = null;
      audio.onended = null;
      audio.onloadedmetadata = null;
      audio.pause();
      isPlayingRef.current = true;

      let fellBack = false;
      const fallback = () => {
        if (seq !== playSeqRef.current || fellBack) return;
        fellBack = true;
        isPlayingRef.current = false;
        queuedRef.current = null;
        speakBrowser(text, priority);
      };

      const finish = () => {
        if (seq !== playSeqRef.current) return;
        isPlayingRef.current = false;
        const nextText = queuedRef.current;
        queuedRef.current = null;
        if (nextText) {
          startServerRef.current(nextText, false);
        }
      };

      audio.defaultPlaybackRate = rateRef.current;
      audio.src = `/api/tts?q=${encodeURIComponent(text)}`;
      audio.playbackRate = rateRef.current;
      audio.onloadedmetadata = () => {
        if (seq === playSeqRef.current) {
          audio.playbackRate = rateRef.current;
        }
      };
      audio.onended = finish;
      audio.onerror = fallback;

      const p = audio.play();
      if (p && typeof p.catch === "function") {
        p.catch((err: unknown) => {
          if (seq !== playSeqRef.current) return;
          const name = err instanceof Error ? err.name : "";
          if (name === "AbortError") return;
          if (name === "NotAllowedError") {
            isPlayingRef.current = false;
            return;
          }
          fallback();
        });
      }
    },
    [ensureAudio, speakBrowser],
  );

  startServerRef.current = speak;

  const updatePrefs = useCallback(
    (patch: Partial<TtsPrefs>) => {
      setPrefs((cur) => {
        const next = { ...cur, ...patch };
        savePrefs(next);
        rateRef.current = next.rate;
        if (patch.rate !== undefined && audioRef.current) {
          audioRef.current.defaultPlaybackRate = next.rate;
          audioRef.current.playbackRate = next.rate;
        }
        if (patch.enabled === false) {
          stopAll();
        }
        return next;
      });
    },
    [stopAll],
  );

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
