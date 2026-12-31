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
  const micActive
