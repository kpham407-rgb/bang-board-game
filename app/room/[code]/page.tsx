"use client";

import Link from "next/link";
import { BrandMark } from "@/components/home/BrandMark";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { getSocket, loadIdentity, loadLook } from "@/lib/socketClient";
import { PlayerView, type AbilityKind, type EventLevel, type PendingAction, type Role } from "@/lib/types";
import TurnAlert from "@/components/TurnAlert";
import { L, useLocale, initLocale, tError } from "@/lib/i18n";
import { LangToggle } from "@/components/LangToggle";
import type { GameError } from "@/lib/errors";
import { Draft } from "@/components/room/Draft";
import { Lobby } from "@/components/room/Lobby";
import { PendingNote } from "@/components/room/PendingNote";
import { ReactionPanel } from "@/components/room/ReactionPanel";
import { Table } from "@/components/room/Table";
import type { VoicePresence } from "@/components/room/VoiceChat";

// Voice chat (WebRTC P2P) + giọng đọc thông báo (TTS). Chỉ chạy trên client.
const VoiceChat = dynamic(() => import("@/components/room/VoiceChat"), { ssr: false });

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const code = String(params.code || "").toUpperCase();
  const locale = useLocale();

  const [view, setView] = useState<PlayerView | null>(null);
  const [error, setError] = useState<GameError | string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rejoinSeq, setRejoinSeq] = useState(0);
  const [voicePresence, setVoicePresence] = useState<VoicePresence>({
    inVoiceIds: [],
    speakingIds: [],
    mutedIds: [],
  });

  useEffect(() => {
    initLocale();
    const socket = getSocket();
    const playerId = loadIdentity(code);
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;

    function attemptRejoin() {
      if (!playerId) {
        router.replace("/");
        return;
      }
      // The look goes back up on every rejoin, not just on the way in: the server holds
      // it only for as long as the room lives, so after a restart this browser is the
      // only thing that still remembers which figure this seat was wearing.
      socket.timeout(8000).emit("rejoin", { code, playerId, look: loadLook() ?? undefined }, (err, res) => {
        if (err || !res?.ok) {
          setError(res?.error ?? { code: "no-such-room" as const });
          redirectTimer = setTimeout(() => router.replace("/
