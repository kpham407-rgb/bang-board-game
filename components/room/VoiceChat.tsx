"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socketClient";
import type { PlayerView } from "@/lib/types";
import { L, useLocale } from "@/lib/i18n";
import { useVoiceAnnouncer } from "./useVoiceAnnouncer";

export type VoicePresence = {
  inVoiceIds: string[];
  speakingIds: string[];
  mutedIds: string[];
};

type RtcPeer = { id: string; playerId: string; name: string };
type RtcSignalPayload =
  | { sdp: RTCSessionDescriptionInit }
  | { candidate: RTCIceCandidateInit };

type RtcSocket = {
  id?: string;
  connected: boolean;
  emit(event: "rtcJoin", payload: { code: string }): void;
  emit(event: "rtcLeave", payload: { code: string }): void;
  emit(event: "rtcSignal", payload: { to: string; data: RtcSignalPayload }): void;
  on(event: "rtcReady", fn: (data: { selfId: string; iceServers: RTCIceServer[]; peers: RtcPeer[] }) => void): void;
  on(event: "rtcPeerJoin", fn: (peer: RtcPeer) => void): void;
  on(event: "rtcPeerLeave", fn: (data: { id: string }) => void): void;
  on(event: "rtcSignal", fn: (msg: { from: string; data: RtcSignalPayload }) => void): void;
  on(event: "disconnect", fn: () => void): void;
  off(event: "rtcReady", fn: (data: { selfId: string; iceServers: RTCIceServer[]; peers: RtcPeer[] }) => void): void;
  off(event: "rtcPeerJoin", fn: (peer: RtcPeer) => void): void;
  off(event: "rtcPeerLeave", fn: (data: { id: string }) => void): void;
  off(event: "rtcSignal", fn: (msg: { from: string; data: RtcSignalPayload }) => void): void;
  off(event: "disconnect", fn: () => void): void;
};

type AnalyserEntry = {
  playerId: string;
  analyser: AnalyserNode;
  source: MediaStreamAudioSourceNode;
  buf: Float32Array;
  lastLoudAt: number;
};

const SPEAK_THRESHOLD = 0.025;
const SPEAK_HOLD_MS = 380;

function rmsLevel(entry: AnalyserEntry): number {
  entry.analyser.getFloatTimeDomainData(entry.buf);
  let sum = 0;
  for (let i = 0; i < entry.buf.length; i++) {
    const v = entry.buf[i];
    sum += v * v;
  }
  return Math.sqrt(sum / entry.buf.length);
}

type AnalyserMap = Map<string, AnalyserEntry>;
type PcMap = Map<string, RTCPeerConnection>;
type IceQueueMap = Map<string, RTCIceCandidateInit[]>;
type AudioElMap = Map<string, HTMLAudioElement>;
type PeerMap = Map<string, RtcPeer>;
type StringSet = Set<string>;
type VolumeMap = Record<string, number>;
type TimerHandle = ReturnType<typeof setTimeout>;

export default function VoiceChat({
  code,
  view,
  rejoinSeq,
  onPresenceChange,
}: {
  code: string;
  view: PlayerView;
  rejoinSeq: number;
  onPresenceChange?: (p: VoicePresence) => void;
}) {
  const locale = useLocale();
  const tts = useVoiceAnnouncer(view);
  const selfPlayerId = view.you.id;
  const floating = view.phase === "playing" || view.phase === "result";

  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [listenOnly, setListenOnly] = useState(false);
  const [muted, setMuted] = useState(false);
  const [pttMode, setPttMode] = useState(false);
  const [pttHeld, setPttHeld] = useState(false);
  const [autoMuteDead, setAutoMuteDead] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [peers, setPeers] = useState<RtcPeer[]>([]);
  const [speakingIds, setSpeakingIds] = useState<string[]>([]);
  const [mutedPlayerIds, setMutedPlayerIds] = useState<string[]>([]);

  const [volumes, setVolumes] = useState<VolumeMap>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const joinTokenRef = useRef(0);
  const joinedRef = useRef(false);
  const selfIdRef = useRef("");
  const selfPlayerIdRef = useRef(selfPlayerId);
  const codeRef = useRef(code);
  const iceServersRef = useRef<RTCIceServer[]>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const localAnalyserRef = useRef<AnalyserEntry | null>(null);
  const remoteAnalysersRef = useRef<AnalyserMap>(new Map());
  const pcsRef = useRef<PcMap>(new Map());
  const pendingIceRef = useRef<IceQueueMap>(new Map());
  const audioElsRef = useRef<AudioElMap>(new Map());
  const peersRef = useRef<PeerMap>(new Map());
  const mutedIdsRef = useRef<StringSet>(new Set());
  const volumesRef = useRef<VolumeMap>({});
  const micActiveRef = useRef(false);
  const lastPresenceKeyRef = useRef("");
  const noticeTimerRef = useRef<TimerHandle | null>(null);

  selfPlayerIdRef.current = selfPlayerId;
  codeRef.current = code;

  const deadAutoMuted =
    autoMuteDead && view.phase === "playing" && !view.you.alive && !view.you.ghost;
  const micActive = joined && !listenOnly && !deadAutoMuted && (pttMode ? pttHeld : !muted);
  micActiveRef.current = micActive;

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 4000);
  }, []);

  const syncPeers = useCallback(() => {
    setPeers([...peersRef.current.values()]);
  }, []);

  const emitPresence = useCallback(
    (inVoice: string[], speaking: string[], mutedList: string[]) => {
      const key = `${inVoice.slice().sort().join(",")}|${speaking.slice().sort().join(",")}|${mutedList.slice().sort().join(",")}`;
      if (key === lastPresenceKeyRef.current) return;
      lastPresenceKeyRef.current = key;
      onPresenceChange?.({
        inVoiceIds: inVoice,
        speakingIds: speaking,
        mutedIds: mutedList,
      });
    },
    [onPresenceChange],
  );

  const detachAnalyser = useCallback((entry: AnalyserEntry | null | undefined) => {
    if (!entry) return;
    try {
      entry.source.disconnect();
      entry.analyser.disconnect();
    } catch {
      // Đã ngắt trước đó
    }
  }, []);

  const closePeer = useCallback(
    (peerSocketId: string) => {
      const pc = pcsRef.current.get(peerSocketId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
        pcsRef.current.delete(peerSocketId);
      }
      pendingIceRef.current.delete(peerSocketId);
      const el = audioElsRef.current.get(peerSocketId);
      if (el) {
        el.pause();
        el.srcObject = null;
        audioElsRef.current.delete(peerSocketId);
      }
      detachAnalyser(remoteAnalysersRef.current.get(peerSocketId));
      remoteAnalysersRef.current.delete(peerSocketId);
    },
    [detachAnalyser],
  );

  const closeAllPeers = useCallback(() => {
    for (const id of [...pcsRef.current.keys()]) closePeer(id);
    peersRef.current.clear();
    syncPeers();
  }, [closePeer, syncPeers]);

  const attachRemoteAudio = useCallback(
    (peer: RtcPeer, stream: MediaStream) => {
      let el = audioElsRef.current.get(peer.id);
      if (!el) {
        el = document.createElement("audio");
        el.autoplay = true;
        el.setAttribute("playsinline", "true");
        audioElsRef.current.set(peer.id, el);
      }
      el.srcObject = stream;
      const pid = peer.playerId;
      el.muted = mutedIdsRef.current.has(pid);
      el.volume = volumesRef.current[pid] ?? 1;
      el.play().catch(() => {});

      const ctx = audioCtxRef.current;
      if (ctx) {
        detachAnalyser(remoteAnalysersRef.current.get(peer.id));
        try {
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          remoteAnalysersRef.current.set(peer.id, {
            playerId: pid,
            analyser,
            source,
            buf: new Float32Array(analyser.fftSize),
            lastLoudAt: 0,
          });
        } catch {
          // Bỏ qua nếu trình duyệt không hỗ trợ tạo source từ stream này
        }
      }
    },
    [detachAnalyser],
  );

  const createPc = useCallback(
    (peer: RtcPeer, shouldOffer: boolean): RTCPeerConnection => {
      closePeer(peer.id);
      const socket = getSocket() as unknown as RtcSocket;
      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcsRef.current.set(peer.id, pc);

      const stream = localStreamRef.current;
      if (stream && stream.getAudioTracks().length > 0) {
        for (const track of stream.getAudioTracks()) {
          pc.addTrack(track, stream);
        }
      } else {
        pc.addTransceiver("audio", { direction: "recvonly" });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit("rtcSignal", {
            to: peer.id,
            data: { candidate: e.candidate.toJSON() },
          });
        }
      };

      pc.ontrack = (e) => {
        const remoteStream = e.streams[0] ?? new MediaStream([e.track]);
        const currentPeer = peersRef.current.get(peer.id) ?? peer;
        attachRemoteAudio(currentPeer, remoteStream);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") {
          flashNotice(
            L(
              locale,
              `Khó kết nối giọng với ${peer.name} (mạng 4G/tường lửa cần TURN)`,
              `Voice connection failed with ${peer.name} (strict NAT may need TURN)`,
            ),
          );
        }
      };

      if (shouldOffer) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription && pcsRef.current.get(peer.id) === pc) {
              socket.emit("rtcSignal", {
                to: peer.id,
                data: { sdp: pc.localDescription.toJSON() },
              });
            }
          })
          .catch(() => {});
      }

      return pc;
    },
    [attachRemoteAudio, closePeer, flashNotice, locale],
  );

  const leaveVoice = useCallback(() => {
    joinTokenRef.current += 1;
    const socket = getSocket() as unknown as RtcSocket;
    if (joinedRef.current && socket.connected) {
      socket.emit("rtcLeave", { code: codeRef.current });
    }
    joinedRef.current = false;
    selfIdRef.current = "";
    closeAllPeers();
    detachAnalyser(localAnalyserRef.current);
    localAnalyserRef.current = null;
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) track.stop();
      localStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setJoined(false);
    setJoining(false);
    setListenOnly(false);
    setPttHeld(false);
    setSpeakingIds([]);
    emitPresence([], [], [...mutedIdsRef.current]);
  }, [closeAllPeers, detachAnalyser, emitPresence]);

  const joinVoice = useCallback(async () => {
    if (joinedRef.current || joining) return;
    const token = ++joinTokenRef.current;
    setJoining(true);

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      try {
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        audioCtxRef.current = ctx;
      } catch {
        audioCtxRef.current = null;
      }
    }

    let stream: MediaStream | null = null;
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch {
        stream = null;
      }
    }

    if (token !== joinTokenRef.current) {
      if (stream) {
        for (const t of stream.getTracks()) t.stop();
      }
      return;
    }

    if (stream) {
      localStreamRef.current = stream;
      setListenOnly(false);
      const ctx = audioCtxRef.current;
      if (ctx) {
        try {
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          localAnalyserRef.current = {
            playerId: selfPlayerIdRef.current,
            analyser,
            source,
            buf: new Float32Array(analyser.fftSize),
            lastLoudAt: 0,
          };
        } catch {
          localAnalyserRef.current = null;
        }
      }
    } else {
      setListenOnly(true);
      flashNotice(
        L(
          locale,
          "Không truy cập được mic — đang ở chế độ chỉ nghe",
          "Microphone unavailable — joined as listen-only",
        ),
      );
    }

    joinedRef.current = true;
    setJoined(true);
    setJoining(false);

    const socket = getSocket() as unknown as RtcSocket;
    if (socket.connected) {
      socket.emit("rtcJoin", { code: codeRef.current });
    }
  }, [flashNotice, joining, locale]);

  // Đồng bộ bật/tắt track mic theo trạng thái mute / PTT / tự tắt khi chết
  useEffect(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    for (const track of stream.getAudioTracks()) {
      track.enabled = micActive;
    }
  }, [micActive]);

  // Đăng ký sự kiện Socket.IO WebRTC
  useEffect(() => {
    const socket = getSocket() as unknown as RtcSocket;

    const onReady = ({
      selfId,
      iceServers,
      peers: existing,
    }: {
      selfId: string;
      iceServers: RTCIceServer[];
      peers: RtcPeer[];
    }) => {
      if (!joinedRef.current) return;
      selfIdRef.current = selfId;
      iceServersRef.current = iceServers;
      closeAllPeers();
      for (const peer of existing) {
        peersRef.current.set(peer.id, peer);
      }
      syncPeers();
      for (const peer of existing) {
        createPc(peer, true);
      }
    };

    const onPeerJoin = (peer: RtcPeer) => {
      if (!joinedRef.current || peer.id === selfIdRef.current) return;
      peersRef.current.set(peer.id, peer);
      syncPeers();
      createPc(peer, false);
    };

    const onPeerLeave = ({ id }: { id: string }) => {
      closePeer(id);
      peersRef.current.delete(id);
      syncPeers();
    };

    const onSignal = async ({ from, data }: { from: string; data: RtcSignalPayload }) => {
      if (!joinedRef.current) return;
      let pc = pcsRef.current.get(from);
      if (!pc) {
        const peer = peersRef.current.get(from) ?? { id: from, playerId: "", name: "Player" };
        pc = createPc(peer, false);
      }
      try {
        if ("sdp" in data) {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const queued = pendingIceRef.current.get(from);
          if (queued?.length) {
            pendingIceRef.current.delete(from);
            for (const cand of queued) {
              await pc.addIceCandidate(cand).catch(() => {});
            }
          }
          if (data.sdp.type === "offer") {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (pc.localDescription && pcsRef.current.get(from) === pc) {
              socket.emit("rtcSignal", {
                to: from,
                data: { sdp: pc.localDescription.toJSON() },
              });
            }
          }
        } else if ("candidate" in data) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(data.candidate).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(from) ?? [];
            list.push(data.candidate);
            pendingIceRef.current.set(from, list);
          }
        }
      } catch {
        // Bỏ qua race condition khi đối phương vừa ngắt kết nối
      }
    };

    const onDisconnect = () => {
      closeAllPeers();
      selfIdRef.current = "";
    };

    socket.on("rtcReady", onReady);
    socket.on("rtcPeerJoin", onPeerJoin);
    socket.on("rtcPeerLeave", onPeerLeave);
    socket.on("rtcSignal", onSignal);
    socket.on("disconnect", onDisconnect);

    return () => {
      socket.off("rtcReady", onReady);
      socket.off("rtcPeerJoin", onPeerJoin);
      socket.off("rtcPeerLeave", onPeerLeave);
      socket.off("rtcSignal", onSignal);
      socket.off("disconnect", onDisconnect);
    };
  }, [closeAllPeers, closePeer, createPc, syncPeers]);

  // Tự nối lại phòng voice sau khi socket reconnect & rejoin hoàn tất
  useEffect(() => {
    if (!joinedRef.current || rejoinSeq === 0) return;
    const socket = getSocket() as unknown as RtcSocket;
    if (socket.connected && socket.id && socket.id !== selfIdRef.current) {
      socket.emit("rtcJoin", { code: codeRef.current });
    }
  }, [rejoinSeq]);

  // Dọn dẹp toàn bộ khi rời trang phòng
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      leaveVoice();
    };
  }, [leaveVoice]);

  // Đo âm lượng mỗi 120ms để bật vòng sáng người đang nói
  useEffect(() => {
    if (!joined) {
      emitPresence([], [], [...mutedIdsRef.current]);
      return;
    }

    const timer = setInterval(() => {
      const now = Date.now();
      const speaking = new Set<string>();

      const localEntry = localAnalyserRef.current;
      if (localEntry && micActiveRef.current) {
        if (rmsLevel(localEntry) > SPEAK_THRESHOLD) localEntry.lastLoudAt = now;
        if (now - localEntry.lastLoudAt < SPEAK_HOLD_MS) speaking.add(selfPlayerIdRef.current);
      }

      for (const entry of remoteAnalysersRef.current.values()) {
        if (!entry.playerId || mutedIdsRef.current.has(entry.playerId)) continue;
        if (rmsLevel(entry) > SPEAK_THRESHOLD) entry.lastLoudAt = now;
        if (now - entry.lastLoudAt < SPEAK_HOLD_MS) speaking.add(entry.playerId);
      }

      const nextList = [...speaking];
      setSpeakingIds((cur) => {
        if (cur.length === nextList.length && cur.every((id) => speaking.has(id))) return cur;
        return nextList;
      });

      const inVoice = [
        selfPlayerIdRef.current,
        ...[...peersRef.current.values()].map((p) => p.playerId).filter(Boolean),
      ];
      emitPresence(inVoice, nextList, [...mutedIdsRef.current]);
    }, 120);

    return () => clearInterval(timer);
  }, [emitPresence, joined, peers]);

  // Phím tắt giữ V để nói (Push-to-Talk)
  useEffect(() => {
    if (!joined || !pttMode || listenOnly) {
      setPttHeld(false);
      return;
    }

    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "KeyV" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditable(e.target)) return;
      setPttHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "KeyV") return;
      setPttHeld(false);
    };
    const onBlur = () => setPttHeld(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [joined, listenOnly, pttMode]);

  // Đóng bảng điều khiển khi bấm/chạm ra ngoài hoặc nhấn Esc
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDocClick);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("pointerdown", onDocClick);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const togglePeerMute = (playerId: string) => {
    const next = new Set(mutedIdsRef.current);
    if (next.has(playerId)) next.delete(playerId);
    else next.add(playerId);
    mutedIdsRef.current = next;
    setMutedPlayerIds([...next]);
    for (const [sid, peer] of peersRef.current.entries()) {
      if (peer.playerId === playerId) {
        const el = audioElsRef.current.get(sid);
        if (el) el.muted = next.has(playerId);
      }
    }
    const inVoice = joined
      ? [selfPlayerId, ...peers.map((p) => p.playerId).filter(Boolean)]
      : [];
    emitPresence(inVoice, speakingIds, [...next]);
  };

  const changePeerVolume = (playerId: string, vol: number) => {
    volumesRef.current = { ...volumesRef.current, [playerId]: vol };
    setVolumes(volumesRef.current);
    for (const [sid, peer] of peersRef.current.entries()) {
      if (peer.playerId === playerId) {
        const el = audioElsRef.current.get(sid);
        if (el) el.volume = vol;
      }
    }
  };

  const nameByPlayerId = (pid: string, fallback: string) =>
    view.players.find((p) => p.id === pid)?.name || fallback;

  const selfSpeaking = speakingIds.includes(selfPlayerId);

  return (
    <div ref={wrapRef} className={`voice-dock${floating ? " floating" : " inline"}`}>
      <div className="voice-pills">
        {!joined ? (
          <button
            type="button"
            className="voice-btn"
            disabled={joining}
            onClick={joinVoice}
            aria-label={L(locale, "Bật đàm thoại nhóm trong phòng", "Join room voice chat")}
            title={L(locale, "Bật đàm thoại nhóm trong phòng", "Join room voice chat")}
          >
            {joining ? (
              "…"
            ) : (
              <>
                <span aria-hidden="true">🎧</span>
                <span className="voice-label">Voice</span>
              </>
            )}
          </button>
        ) : (
          <div className={`voice-group${selfSpeaking ? " speaking" : ""}`}>
            <button
              type="button"
              className={`voice-btn joined${micActive ? " active" : " muted"}`}
              disabled={listenOnly || deadAutoMuted}
              onClick={() => {
                if (pttMode) return;
                setMuted((m) => !m);
              }}
              onPointerDown={() => {
                if (pttMode && !listenOnly && !deadAutoMuted) setPttHeld(true);
              }}
              onPointerUp={() => {
                if (pttMode) setPttHeld(false);
              }}
              onPointerLeave={() => {
                if (pttMode) setPttHeld(false);
              }}
              onPointerCancel={() => {
                if (pttMode) setPttHeld(false);
              }}
              title={
                listenOnly
                  ? L(locale, "Chế độ chỉ nghe", "Listen-only mode")
                  : deadAutoMuted
                  ? L(locale, "Đã tự tắt mic khi bạn bị loại", "Auto-muted while eliminated")
                  : pttMode
                  ? L(locale, "Giữ phím V hoặc giữ nút này để nói", "Hold V or this button to talk")
                  : muted
                  ? L(locale, "Bật mic", "Unmute mic")
                  : L(locale, "Tắt mic", "Mute mic")
              }
            >
              {listenOnly ? "🎧" : micActive ? "🎙️" : "🔇"}
              <span>{peers.length + 1}</span>
            </button>
            <button
              type="button"
              className="voice-btn caret"
              aria-expanded={open}
              aria-label={L(locale, "Cài đặt voice & giọng đọc", "Voice & announcer settings")}
              onClick={() => setOpen((o) => !o)}
            >
              ▾
            </button>
          </div>
        )}

        <button
          type="button"
          className={`voice-btn tts${tts.enabled ? " active" : ""}`}
          disabled={!tts.supported}
          onClick={tts.toggleEnabled}
          title={
            !tts.supported
              ? L(locale, "Trình duyệt không hỗ trợ đọc tự động", "Speech synthesis unsupported")
              : tts.enabled
              ? L(locale, "Tắt giọng đọc thông báo", "Disable voice announcer")
              : L(locale, "Bật giọng đọc thông báo", "Enable voice announcer")
          }
        >
          {tts.enabled ? "🔊" : "🔈"}
        </button>

        {!joined && (
          <button
            type="button"
            className="voice-btn caret solo"
            aria-expanded={open}
            aria-label={L(locale, "Cài đặt giọng đọc", "Announcer settings")}
            onClick={() => setOpen((o) => !o)}
          >
            ▾
          </button>
        )}
      </div>

      {notice && <div className="voice-toast">{notice}</div>}

      {open && (
        <div className="voice-popover">
          <div className="voice-section">
            <div className="voice-sec-title">
              {L(locale, "Đàm thoại phòng (WebRTC)", "Room Voice (WebRTC)")}
            </div>
            {!joined ? (
              <button type="button" className="voice-action-primary" onClick={joinVoice} disabled={joining}>
                {L(locale, "🎧 Vào voice", "🎧 Join voice")}
              </button>
            ) : (
              <>
                <div className="voice-toggle-row">
                  <label className="voice-check">
                    <input
                      type="checkbox"
                      checked={pttMode}
                      disabled={listenOnly}
                      onChange={(e) => setPttMode(e.target.checked)}
                    />
                    <span>{L(locale, "Giữ phím V để nói (PTT)", "Hold V to talk (PTT)")}</span>
                  </label>
                  <label className="voice-check">
                    <input
                      type="checkbox"
                      checked={autoMuteDead}
                      disabled={listenOnly}
                      onChange={(e) => setAutoMuteDead(e.target.checked)}
                    />
                    <span>{L(locale, "Tự tắt mic khi bị loại", "Auto-mute when eliminated")}</span>
                  </label>
                </div>

                <div className="voice-peer-list">
                  <div className="voice-peer">
                    <span className={`voice-dot${selfSpeaking ? " on" : ""}`} />
                    <span className="voice-peer-name">
                      {view.you.name} ({L(locale, "bạn", "you")})
                    </span>
                    <small className="voice-peer-state">
                      {listenOnly
                        ? L(locale, "Chỉ nghe", "Listen")
                        : deadAutoMuted
                        ? L(locale, "Khóa mic", "Locked")
                        : micActive
                        ? L(locale, "Mở mic", "Live")
                        : L(locale, "Tắt mic", "Muted")}
                    </small>
                  </div>

                  {peers.map((peer) => {
                    const pMuted = mutedPlayerIds.includes(peer.playerId);
                    const pSpeaking = speakingIds.includes(peer.playerId);
                    const vol = volumes[peer.playerId] ?? 1;
                    return (
                      <div key={peer.id} className="voice-peer">
                        <span className={`voice-dot${pSpeaking ? " on" : ""}`} />
                        <span className="voice-peer-name" title={nameByPlayerId(peer.playerId, peer.name)}>
                          {nameByPlayerId(peer.playerId, peer.name)}
                        </span>
                        <input
                          type="range"
                          className="voice-vol"
                          min={0}
                          max={1}
                          step={0.05}
                          value={pMuted ? 0 : vol}
                          onChange={(e) => changePeerVolume(peer.playerId, Number(e.target.value))}
                          aria-label={L(locale, "Âm lượng", "Volume")}
                        />
                        <button
                          type="button"
                          className={`voice-mini-btn${pMuted ? " muted" : ""}`}
                          onClick={() => togglePeerMute(peer.playerId)}
                          title={
                            pMuted
                              ? L(locale, "Bật tiếng người này", "Unmute peer")
                              : L(locale, "Tắt tiếng người này", "Mute peer")
                          }
                        >
                          {pMuted ? "🔇" : "🔊"}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <button type="button" className="voice-action-leave" onClick={leaveVoice}>
                  {L(locale, "Rời voice", "Leave voice")}
                </button>
              </>
            )}
          </div>

          <div className="voice-section">
            <div className="voice-sec-title">
              {L(locale, "Giọng đọc thông báo (TTS)", "Voice Announcer (TTS)")}
            </div>
            {!tts.supported ? (
              <p className="voice-note">
                {L(locale, "Trình duyệt này không hỗ trợ speechSynthesis.", "speechSynthesis is not supported here.")}
              </p>
            ) : (
              <div className="voice-toggle-row">
                <label className="voice-check">
                  <input type="checkbox" checked={tts.enabled} onChange={tts.toggleEnabled} />
                  <span>{L(locale, "Tự đọc diễn biến ván", "Read game events aloud")}</span>
                </label>
                <label className="voice-check">
                  <input
                    type="checkbox"
                    checked={tts.onlyMine}
                    onChange={(e) => tts.setOnlyMine(e.target.checked)}
                  />
                  <span>{L(locale, "Chỉ đọc việc liên quan đến bạn", "Only announce events involving you")}</span>
                </label>
                <div className="voice-rate-row">
                  <span>{L(locale, "Tốc độ", "Speed")}</span>
                  <select value={tts.rate} onChange={(e) => tts.setRate(Number(e.target.value))}>
                    <option value={0.9}>0.9x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.1}>1.1x</option>
                    <option value={1.25}>1.25x</option>
                    <option value={1.4}>1.4x</option>
                  </select>
                  <button type="button" className="voice-mini-btn text" onClick={tts.testVoice}>
                    {L(locale, "Thử", "Test")}
                  </button>
                </div>
                {tts.viVoices.length > 0 ? (
                  <div className="voice-rate-row">
                    <span>Giọng đọc</span>
                    <select
                      value={tts.voiceURI}
                      onChange={(e) => tts.setVoiceURI(e.target.value)}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      <option value="">Tự chọn giọng Việt tốt nhất</option>
                      {tts.viVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <p className="voice-note">
                    Đang dùng giọng đọc tiếng Việt trực tiếp (tự dự phòng trình duyệt nếu mất kết nối).
                  </p>
                )}
              </div>
            )}
          </div>

          <p className="voice-note">
            {L(
              locale,
              "Mẹo: nên đeo tai nghe nếu bật cả Voice và giọng đọc để tránh vọng tiếng.",
              "Tip: wear headphones when using both Voice and Announcer to prevent echo.",
            )}
          </p>
        </div>
      )}
    </div>
  );
}
