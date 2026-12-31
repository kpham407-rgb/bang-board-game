"use client";

import { useEffect, useState } from "react";
import { AbilityKind, Character, PendingAction, PlayerView, PlayerPublic, ROLE_EMOJI } from "@/lib/types";
import { CARD_DEF_BY_ID, type Card } from "@/lib/cards";
import { getIntroSeen, setIntroSeen } from "@/lib/prefs";
import { useDisplayPrefs } from "./useDisplayPrefs";
import { useTableFeedback } from "./useTableFeedback";
import { L, useLocale, roleLabel, tError } from "@/lib/i18n";
import { AbilityBar, ABILITY_SPEC } from "./AbilityBar";
import { Board2D, CharacterAbilityList } from "./Board2D";
import { GreenCardBar } from "./GreenCardBar";
import { Briefing } from "./Briefing";
import { CardModal } from "./CardModal";
import { CharacterFace } from "./CharacterFace";
import { HandCard } from "./HandCard";
import { DrawControls } from "./DrawControls";
import { EventBanner } from "./EventBanner";
import { EventChips } from "./EventChips";
import { PredictPanel } from "./PredictPanel";
import { PredictReveal } from "./PredictReveal";
import { MissionChip } from "./MissionChip";
import { MissionReveal } from "./MissionReveal";
import { LogPanel } from "./LogPanel";
import { FloatingLog } from "./FloatingLog";
import { ResultOverlay } from "./ResultOverlay";
import { SettingsMenu } from "./SettingsMenu";
import { TableChoice } from "./TableChoice";
import type { VoicePresence } from "./VoiceChat";

export function Table({
  view,
  voicePresence,
  onDraw,
  onPlay,
  onRespond,
  onDiscard,
  onUseAbility,
  onUseEquip,
  onEndTurn,
  onSurrender,
  onRestart,
  onPlayAgain,
  onChoose,
  onPredict,
  onCancelPredict,
}: {
  view: PlayerView;
  voicePresence?: VoicePresence;
  onDraw: (source?: "deck" | "discard" | "player" | "equipment", targetId?: string, cardId?: string) => void;
  onPlay: (cardId: string, targetId?: string, targetCardId?: string, payCardIds?: string[]) => void;
  onRespond: (type: PendingAction, cardId?: string) => void;
  onDiscard: (cardId: string) => void;
  onUseAbility: (kind: AbilityKind, cardIds: string[], targetId?: string) => void;
  onUseEquip: (cardId: string, targetId?: string) => void;
  onEndTurn: () => void;
  onSurrender: () => void;
  onRestart: () => void;
  onPlayAgain: () => void;
  onChoose: (cardId: string) => void;
  onPredict: (subjectId: string, value: string) => void;
  onCancelPredict: (subjectId: string) => void;
}) {
  const locale = useLocale();
  const you = view.you;
  const acting = you.alive || you.ghost;
  const isMyTurn = view.turnSeat != null && view.turnSeat === you.seat && acting;
  const overLimit = Math.max(0, you.hand.length - you.handLimit);
  const inPlayPhase = isMyTurn && you.turnPhase !== "draw";

  const [aiming, setAiming] = useState<{
    id: string;
    defId: string;
    ability?: { kind: AbilityKind; cardIds: string[] };
    pay?: string[];
    green?: boolean;
  } | null>(null);
  const [confirmPlay, setConfirmPlay] = useState<Card | null>(null);
  const tableChoice = view.pending?.kind === "store" || view.pending?.kind === "kit";
  const [ability, setAbility] = useState<{ kind: AbilityKind; pick: string[] } | null>(null);
  const [paying, setPaying] = useState<{ card: Card; pick: string[] } | null>(null);
  const [confirmPay, setConfirmPay] = useState<{ card: Card; pay: string[] } | null>(null);
  const [greenAim, setGreenAim] = useState<string | null>(null);
  const [discardMode, setDiscardMode] = useState<null | "forced" | "free">(null);
  const discarding = discardMode !== null;
  const setDiscarding = (on: boolean) => setDiscardMode(on ? "forced" : null);
  const [discardPick, setDiscardPick] = useState<string[]>([]);
  const [infoCard, setInfoCard] = useState<Card | null>(null);
  const [charView, setCharView] = useState<Character | null>(null);
  const [confirmSurrender, setConfirmSurrender] = useState(false);
  const [playerInfo, setPlayerInfo] = useState<PlayerPublic | null>(null);
  const { fx, toggleFx, shotCam, toggleShotCam, models, toggleModels, sfx, toggleSfx, lowSpec, toggleLowSpec } =
    useDisplayPrefs();
  const [briefing, setBriefing] = useState(false);

  useEffect(() => {
    if (!getIntroSeen()) setBriefing(true);
  }, []);
  const closeBriefing = () => {
    setIntroSeen();
    setBriefing(false);
  };

  const inspectCard = (c: Card) => setInfoCard(c);
  const showRole = () => setBriefing(true);
  const {
    marquee,
    clearMarquee,
    eventBatch,
    dismissEvents,
    reveal,
    dismissReveal,
    missionReveal,
    dismissMission,
    justDrew,
    notice,
    flash,
  } = useTableFeedback(view);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setInfoCard(null);
      setCharView(null);
      setPlayerInfo(null);
      closeBriefing();
      dismissEvents();
      setConfirmSurrender(false);
      setDiscarding(false);
      setAiming(null);
      setAbility(null);
      setPaying(null);
      setGreenAim(null);
      setConfirmPlay(null);
      setConfirmPay(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dismissEvents]);

  useEffect(() => {
    if (discardMode === "forced" && overLimit === 0) {
      onEndTurn();
      setDiscardMode(null);
    }
  }, [discardMode, overLimit, onEndTurn]);

  useEffect(() => {
    if (!inPlayPhase && discarding) setDiscardMode(null);
  }, [inPlayPhase, discarding]);

  useEffect(() => {
    if (!discarding) setDiscardPick([]);
  }, [discarding]);

  useEffect(() => {
    setDiscardPick((s) => {
      const live = s.filter((id) => you.hand.some((c) => c.id === id));
      return live.length === s.length ? s : live;
    });
  }, [you.hand]);

  useEffect(() => {
    setConfirmPlay((c) => (c && inPlayPhase && you.hand.some((h) => h.id === c.id) ? c : null));
  }, [inPlayPhase, you.hand]);

  const isTargeted = (defId: string) => !!CARD_DEF_BY_ID[defId]?.target;
  const swapPair = you.character?.effect.useAs;
  const bangLike = (defId: string) =>
    defId === "bang" || (!!swapPair && swapPair.includes("bang") && swapPair.includes(defId));
  const needsTarget = (defId: string) => isTargeted(defId) || bangLike(defId);

  const blockOneCard = (defId: string) => {
    if (you.jailed) {
      flash(L(locale, "Đang bị giam — chỉ bỏ bài rồi kết thúc lượt", "In jail — discard down, then end the turn."));
      return true;
    }
    if (defId === "missed" && !bangLike(defId)) {
      flash(tError(locale, { code: "missed-is-reaction-only" }));
      return true;
    }
    if (bangLike(defId) && !you.canBang) {
      flash(L(locale, "Bạn hết lượt Bang!", "No Bang! left this turn."));
      return true;
    }
    if (you.blockedDefIds.includes(defId)) {
      flash(
        you.playedDefsThisTurn.includes(defId)
          ? L(locale, "Lá này đã dùng trong lượt này", "This card was already played this turn.")
          : L(locale, "Sự kiện đang chặn lá này", "An event blocks this card.")
      );
      return true;
    }
    return false;
  };

  const cardAction = (card: Card) => {
    if (ability) {
      const spec = ABILITY_SPEC[ability.kind];
      const next = ability.pick.includes(card.id)
        ? ability.pick.filter((x) => x !== card.id
