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
import { viCardName } from "@/lib/cardVi";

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
        ? ability.pick.filter((x) => x !== card.id)
        : [...ability.pick, card.id];
      if (next.length < spec.need) return setAbility({ ...ability, pick: next });
      setAbility(null);
      if (spec.aims) setAiming({ id: "", defId: "bang", ability: { kind: ability.kind, cardIds: next } });
      else onUseAbility(ability.kind, next);
      return;
    }
    if (view.pending?.kind === "toss" && view.pending.youMustRespond) {
      return onRespond("toss", card.id);
    }
    if (!inPlayPhase) return;
    if (paying) {
      const need = CARD_DEF_BY_ID[paying.card.defId]?.costDiscard ?? 0;
      if (card.id === paying.card.id) return;
      const next = paying.pick.includes(card.id)
        ? paying.pick.filter((x) => x !== card.id)
        : [...paying.pick, card.id];
      if (next.length < need) return setPaying({ ...paying, pick: next });
      const played = paying.card;
      setPaying(null);
      if (needsTarget(played.defId)) return setAiming({ id: played.id, defId: played.defId, pay: next });
      setConfirmPay({ card: played, pay: next });
      return;
    }
    if (discarding) {
      return setDiscardPick((s) => (s.includes(card.id) ? s.filter((x) => x !== card.id) : [...s, card.id]));
    }
    if (blockOneCard(card.defId)) return;
    if ((CARD_DEF_BY_ID[card.defId]?.costDiscard ?? 0) > 0) {
      return setPaying({ card, pick: [] });
    }
    if (needsTarget(card.defId)) {
      return setAiming({ id: card.id, defId: card.defId });
    }
    setConfirmPlay(card);
  };

  const handleGreenPress = (cardId: string) => {
    const c = you.equipment.find((x) => x.id === cardId);
    if (!c) return;
    setAbility(null);
    setPaying(null);
    setConfirmPay(null);
    setDiscarding(false);
    if (greenAim === cardId) {
      setGreenAim(null);
      return setAiming(null);
    }
    if (CARD_DEF_BY_ID[c.defId]?.target) {
      setGreenAim(cardId);
      setAiming({ id: cardId, defId: c.defId, green: true });
    } else {
      onUseEquip(cardId);
    }
  };

  const freeMax = Math.max(0, you.hand.length - 1);
  const discardOk =
    discardMode === "forced"
      ? discardPick.length === overLimit
      : discardPick.length >= 1 && discardPick.length <= freeMax;
  const confirmDiscard = () => {
    if (!discardOk) return;
    for (const id of discardPick) onDiscard(id);
    if (discardMode === "free") setDiscardMode(null);
  };

  const canTarget = (p: (typeof view.players)[number]) => {
    if (!aiming) return false;
    const ids = aiming.ability
      ? you.abilityTargets
      : aiming.green
      ? you.greenTargets[aiming.id]
      : you.legalTargets[aiming.id] ?? you.legalTargets[aiming.defId];
    return !!ids?.includes(p.id);
  };

  const fireAt = (targetId: string, targetCardId?: string) => {
    if (!aiming) return;
    if (aiming.ability) onUseAbility(aiming.ability.kind, aiming.ability.cardIds, targetId);
    else if (aiming.green) onUseEquip(aiming.id, targetId);
    else onPlay(aiming.id, targetId, targetCardId, aiming.pay);
    setAiming(null);
    setGreenAim(null);
  };

  const veraPick = view.pending?.kind === "copy" && view.pending.youMustRespond;
  const brennanDraw =
    isMyTurn &&
    you.turnPhase === "draw" &&
    !view.pending &&
    you.legalDrawTargets.length > 0 &&
    you.character?.effect.drawMode === "brennan";
  const pickOwnerIds = brennanDraw
    ? you.legalDrawTargets
    : aiming?.defId === "cat-balou" || aiming?.defId === "panic"
    ? view.players.filter((p) => canTarget(p)).map((p) => p.id)
    : [];

  const aimText: Record<string, [string, string]> = {
    bang: [`Chọn mục tiêu Bang! (trong tầm ${you.range})`, `Choose a Bang! target (range ${you.range})`],
    missed: [`Dùng Né làm Bang! — chọn mục tiêu (trong tầm ${you.range})`, `Missed! as Bang! — choose a target (range ${you.range})`],
    jail: ["Chọn người để bỏ tù (không phải Sheriff)", "Choose someone to jail (not the Sheriff)"],
    panic: ["Khoảng cách 1: bấm thẻ đối thủ (rút mù) hoặc bấm thanh trang bị (lấy lá đó)", "Distance 1: click opponent card (random hand card) or equipment bar"],
    duel: ["Chọn người để Duel", "Choose someone to Duel"],
    "cat-balou": ["Bấm thẻ đối thủ (bỏ mù 1 lá tay) hoặc bấm thanh trang bị để bỏ lá đó", "Click opponent card (random hand card) or equipment bar to discard"],
  };

  return (
    <div className="card wide" style={{ marginTop: 16 }}>
      <Board2D
        view={view}
        voicePresence={voicePresence}
        targetIds={
          veraPick
            ? view.players.filter((p) => p.alive && p.id !== you.id).map((p) => p.id)
            : brennanDraw
            ? []
            : aiming
            ? view.players.filter((p) => canTarget(p)).map((p) => p.id)
            : []
        }
        pickOwnerIds={pickOwnerIds}
        stealIds={isMyTurn && you.turnPhase === "draw" && !aiming && !brennanDraw ? you.legalDrawTargets : []}
        brennanMode={brennanDraw}
        canDraw={isMyTurn && you.turnPhase === "draw" && !aiming}
        usableGreenIds={you.usableGreenIds}
        activeGreenId={greenAim}
        tossEquipActive={view.pending?.kind === "toss" && view.pending.youMustRespond}
        onPickTarget={(id) => (veraPick ? onRespond("pass", id) : fireAt(id))}
        onPickCard={(ownerId, cardId) =>
          brennanDraw ? onDraw("equipment", ownerId, cardId) : fireAt(ownerId, cardId)
        }
        onDrawDeck={() => onDraw()}
        onSteal={(id) => onDraw("player", id)}
        onInspect={inspectCard}
        onInspectPlayer={setPlayerInfo}
        onPressGreen={handleGreenPress}
        onTossEquip={(cardId) => onRespond("toss", cardId)}
        onShowRole={showRole}
        onInspectSelfChar={() => you.character && setCharView(you.character)}
      />

      {marquee && (
        <div className="marquee-wrap">
          <span key={marquee} className="marquee-track" onAnimationEnd={clearMarquee}>
            {marquee}
          </span>
        </div>
      )}

      {eventBatch.length > 0 && (
        <EventBanner key={eventBatch[0].seq} evs={eventBatch} onDone={dismissEvents} />
      )}

      {reveal && (
        <PredictReveal key={reveal.seq} reveal={reveal} view={view} onDone={dismissReveal} />
      )}

      {missionReveal && (
        <MissionReveal key={missionReveal.seq} reveal={missionReveal} view={view} onDone={dismissMission} />
      )}

      {notice && (
        <div
          style={{
            position: "fixed",
            left: "50%",
            top: 96,
            transform: "translateX(-50%)",
            zIndex: 1200,
            background: "rgba(180,40,40,0.95)",
            color: "#fff",
            padding: "9px 18px",
            borderRadius: 10,
            fontFamily: "system-ui, sans-serif",
            fontWeight: 600,
            boxShadow: "0 6px 20px rgba(0,0,0,.5)",
            pointerEvents: "none",
            maxWidth: "90vw",
            textAlign: "center",
          }}
        >
          {notice}
        </div>
      )}

      {infoCard && <CardModal card={infoCard} onClose={() => setInfoCard(null)} showEffect />}

      {confirmPlay && (
        <CardModal
          card={confirmPlay}
          showEffect
          onClose={() => setConfirmPlay(null)}
          actions={[
            {
              label: L(locale, "Đánh lá này", "Play it"),
              onClick: () => {
                const c = confirmPlay;
                setConfirmPlay(null);
                onPlay(c.id);
              },
            },
            { label: L(locale, "Hủy", "Cancel"), onClick: () => setConfirmPlay(null), ghost: true },
          ]}
        />
      )}

      {confirmPay && (
        <CardModal
          card={confirmPay.card}
          showEffect
          onClose={() => {
            const back = confirmPay;
            setConfirmPay(null);
            setPaying({ card: back.card, pick: [] });
          }}
          actions={[
            {
              label: L(locale, `Đánh, bỏ ${confirmPay.pay.length} lá`, `Play, discard ${confirmPay.pay.length}`),
              onClick: () => {
                const c = confirmPay;
                setConfirmPay(null);
                onPlay(c.card.id, undefined, undefined, c.pay);
              },
            },
            {
              label: L(locale, "Huỷ", "Cancel"),
              onClick: () => {
                const back = confirmPay;
                setConfirmPay(null);
                setPaying({ card: back.card, pick: [] });
              },
              ghost: true,
            },
          ]}
        />
      )}

      {confirmSurrender && (
        <div
          onClick={() => setConfirmSurrender(false)}
          style={{ position: "fixed", inset: 0, zIndex: 1150, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, maxWidth: 340, background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 16, padding: "24px 22px", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
            <div style={{ fontSize: 40 }}>🏳️</div>
            <div style={{ fontWeight: 800, fontSize: "1.15rem", color: "var(--text)" }}>{L(locale, "Đầu hàng?", "Surrender?")}</div>
            <p className="muted" style={{ lineHeight: 1.5 }}>
              {L(locale, "Bạn sẽ bị loại khỏi ván, lộ vai và bỏ hết bài. Không thể hoàn tác.", "You'll be eliminated, your role revealed and cards discarded. This can't be undone.")}
            </p>
            <div style={{ display: "flex", gap: 12 }}>
              <button style={{ width: "auto", padding: "12px 28px", background: "#c0392b" }} onClick={() => { setConfirmSurrender(false); onSurrender(); }}>{L(locale, "🏳️ Đầu hàng", "🏳️ Surrender")}</button>
              <button className="ghost" style={{ width: "auto", padding: "12px 24px" }} onClick={() => setConfirmSurrender(false)}>{L(locale, "Hủy", "Cancel")}</button>
            </div>
          </div>
        </div>
      )}

      {playerInfo && (
        <div
          onClick={() => setPlayerInfo(null)}
          style={{ position: "fixed", inset: 0, zIndex: 1100, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
        >
          <div onClick={(e) => e.stopPropagation()} className="tqs-info-modal">
            <div style={{ fontWeight: 800, fontSize: "1.15rem", color: "var(--text)" }}>
              {playerInfo.name} {playerInfo.ghost ? "👻" : !playerInfo.alive && "☠️"}
            </div>
            <div className="role-badge">
              {playerInfo.role
                ? `${ROLE_EMOJI[playerInfo.role]} ${roleLabel(locale, playerInfo.role)}`
                : L(locale, "🎭 Vai ẩn", "🎭 Hidden role")}
            </div>
            {playerInfo.character && (
              <div className="tqs-info-char-row">
                <CharacterFace c={playerInfo.character} />
                <div className="tqs-info-skills">
                  <strong style={{ color: "var(--moon)", fontSize: "1rem" }}>{playerInfo.character.name}</strong>
                  <CharacterAbilityList c={playerInfo.character} />
                </div>
              </div>
            )}
            <button style={{ width: "auto", padding: "9px 24px" }} onClick={() => setPlayerInfo(null)}>
              {L(locale, "Đóng", "Close")}
            </button>
          </div>
        </div>
      )}

      {charView && (
        <div
          onClick={() => setCharView(null)}
          style={{ position: "fixed", inset: 0, zIndex: 1100, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
        >
          <div onClick={(e) => e.stopPropagation()} className="tqs-info-modal">
            <div className="tqs-info-char-row">
              <CharacterFace c={charView} />
              <div className="tqs-info-skills">
                <strong style={{ color: "var(--moon)", fontSize: "1.05rem" }}>{charView.name}</strong>
                <CharacterAbilityList c={charView} />
              </div>
            </div>
            <button style={{ width: "auto", padding: "9px 24px" }} onClick={() => setCharView(null)}>
              {L(locale, "Đóng", "Close")}
            </button>
          </div>
        </div>
      )}

      {briefing && you.role && (
        <Briefing role={you.role} character={you.character} onClose={closeBriefing} />
      )}

      <ResultOverlay view={view} onRestart={onRestart} onPlayAgain={onPlayAgain} />
      <TableChoice pending={view.pending ?? null} youName={view.you.name} onChoose={onChoose} />

      {/* Nút điều khiển đặt gọn bên trái thanh trên cùng */}
      <div className="tqs-hud-topleft">
        {view.you.isHost && (
          <button
            className="ghost"
            style={{ width: "auto", padding: "4px 10px", fontSize: "0.8rem" }}
            onClick={onRestart}
          >
            {L(locale, "🏠 Phòng chờ", "🏠 Lobby")}
          </button>
        )}
        <SettingsMenu
          fx={fx}
          onToggleFx={toggleFx}
          shotCam={shotCam}
          onToggleShotCam={toggleShotCam}
          models={models}
          onToggleModels={toggleModels}
          sfx={sfx}
          onToggleSfx={toggleSfx}
          lowSpec={lowSpec}
          onToggleLowSpec={toggleLowSpec}
          canSurrender={you.alive && view.phase === "playing"}
          onSurrender={() => setConfirmSurrender(true)}
        />
      </div>

      {/* Sự kiện, nhiệm vụ phụ, dự đoán lượt — nằm trong vùng trống giữa bàn */}
      <div className="tqs-chips-dock">
        <EventChips events={view.events} />
        <MissionChip view={view} />
        <PredictPanel view={view} onPredict={onPredict} onCancelPredict={onCancelPredict} />
      </div>

      <FloatingLog logCount={view.log.length} inboxCount={you.inbox.length}>
        <LogPanel log={view.log} inbox={you.inbox} youName={you.name} onInspect={setInfoCard} />
      </FloatingLog>

      {/* Hộp hành động lượt đặt ngay trên cột trang bị góc phải dưới */}
      {acting && isMyTurn && !aiming && !tableChoice && (
        <div className="tqs-turn-dock">
          {you.jailed && (
            <div style={{ fontSize: "0.78rem", lineHeight: 1.35, color: "#ffcf8f", textAlign: "center" }}>
              {L(
                locale,
                `⛓️ Đang bị giam — mất lượt. Bỏ xuống ${you.handLimit} lá rồi kết thúc.`,
                `⛓️ In jail — turn lost. Discard down to ${you.handLimit}, then end.`
              )}
            </div>
          )}
          {you.turnPhase === "draw" ? (
            <DrawControls you={you} onDraw={onDraw} />
          ) : discarding ? (
            <div style={{ display: "flex", gap: 6 }}>
              <button onClick={confirmDiscard} disabled={!discardOk} style={{ flex: 1, padding: "9px 10px", fontSize: "0.86rem" }}>
                {discardMode === "forced"
                  ? L(locale, `Xác nhận bỏ ${discardPick.length}/${overLimit}`, `Confirm ${discardPick.length}/${overLimit}`)
                  : L(locale, `Bỏ ${discardPick.length} lá`, `Discard ${discardPick.length}`)}
              </button>
              <button
                className="ghost"
                style={{ width: "auto", padding: "9px 10px", fontSize: "0.84rem" }}
                onClick={() => setDiscardMode(null)}
              >
                {L(locale, "Huỷ", "Cancel")}
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 6 }}>
              <button
                style={{ flex: 1, padding: "9px 10px", fontSize: "0.88rem" }}
                onClick={() => {
                  if (overLimit === 0) return onEndTurn();
                  setAiming(null);
                  setAbility(null);
                  setDiscardMode("forced");
                }}
              >
                {overLimit > 0
                  ? L(locale, `Kết thúc → bỏ ${overLimit} lá`, `End → discard ${overLimit}`)
                  : L(locale, "Kết thúc lượt →", "End turn →")}
              </button>
              {overLimit === 0 && you.hand.length >= 2 && (
                <button
                  className="ghost"
                  style={{ width: "auto", padding: "9px 10px", fontSize: "0.86rem" }}
                  title={L(locale, "Tự bỏ bài khỏi tay", "Throw cards away by choice")}
                  onClick={() => {
                    setAiming(null);
                    setAbility(null);
                    setDiscardMode("free");
                  }}
                >
                  🗑️
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <GreenCardBar view={view} active={greenAim} onPress={handleGreenPress} />

      <AbilityBar
        view={view}
        active={ability?.kind ?? null}
        picked={ability?.pick.length ?? 0}
        onPress={(kind) => {
          setDiscarding(false);
          if (ability?.kind === kind) return setAbility(null);
          if (ABILITY_SPEC[kind].need === 0) return onUseAbility(kind, []);
          setAbility({ kind, pick: [] });
        }}
      />

      {aiming && (
        <div className="tqs-banner aiming">
          <span>
            🎯 {L(locale, aimText[aiming.defId]?.[0] ?? "Bấm thẻ đối thủ để chọn mục tiêu", aimText[aiming.defId]?.[1] ?? "Click an opponent to pick a target")}
          </span>
          <button className="ghost" style={{ width: "auto", padding: "5px 12px", flexShrink: 0 }} onClick={() => setAiming(null)}>
            {L(locale, "Hủy", "Cancel")}
          </button>
        </div>
      )}

      {brennanDraw && !aiming && (
        <div className="tqs-banner aiming">
          <span>
            🎯 {L(locale, "Pat Brennan: bấm 1 thanh trang bị đang sáng để lấy lá đó (hoặc bấm chồng bài rút)", "Pat Brennan: click a glowing equipment bar (or the deck)")}
          </span>
        </div>
      )}

      {you.ghost && !aiming && (
        <div className="tqs-banner ghost">
          <span>👻</span>
          <span>
            {L(
              locale,
              "Lượt ma — không ai bắn được bạn, và bạn cũng không hồi máu. Hết lượt là nằm xuống lại.",
              "Ghost turn — nothing can shoot you and nothing can heal you. You lie back down when it ends."
            )}
          </span>
        </div>
      )}

      {/* Hàng bài trên tay nằm gọn giữa Hồ sơ (trái) và Trang bị (phải) */}
      {acting && (
        <div className={`tqs-hand-dock${you.hand.length > 7 ? " dense" : ""}`}>
          {you.hand.map((c) => (
            <div key={c.id} className="tqs-hand-item">
              <HandCard
                card={c}
                canInteract={
                  (inPlayPhase && !view.pending) ||
                  !!ability ||
                  !!paying ||
                  (view.pending?.kind === "toss" && view.pending.youMustRespond)
                }
                entering={justDrew.has(c.id)}
                selected={
                  !!ability?.pick.includes(c.id) ||
                  !!paying?.pick.includes(c.id) ||
                  paying?.card.id === c.id ||
                  discardPick.includes(c.id) ||
                  aiming?.id === c.id
                }
                onTap={() => cardAction(c)}
                onInspect={() => setInfoCard(c)}
              />
            </div>
          ))}
        </div>
      )}

      {inPlayPhase && !aiming && you.hand.length > 0 && (
        <div className="tqs-hand-hint">
          {paying
            ? L(
                locale,
                `${viCardName(paying.card.defId, paying.card.name)}: chạm ${CARD_DEF_BY_ID[paying.card.defId]?.costDiscard} lá nữa để trả giá (${paying.pick.length}/${CARD_DEF_BY_ID[paying.card.defId]?.costDiscard})`,
                `${viCardName(paying.card.defId, paying.card.name)}: tap ${CARD_DEF_BY_ID[paying.card.defId]?.costDiscard} more card(s) to pay (${paying.pick.length}/${CARD_DEF_BY_ID[paying.card.defId]?.costDiscard})`
              )
            : ability
            ? `${L(locale, ABILITY_SPEC[ability.kind].picking[0], ABILITY_SPEC[ability.kind].picking[1])} (${ability.pick.length}/${ABILITY_SPEC[ability.kind].need})`
            : discardMode === "forced"
            ? L(locale, `Chọn ${overLimit} lá để bỏ (${discardPick.length}/${overLimit})`, `Pick ${overLimit} to discard (${discardPick.length}/${overLimit})`)
            : discardMode === "free"
            ? L(locale, `Chạm lá để tự bỏ — chừa lại ít nhất 1 lá (${discardPick.length}/${freeMax})`, `Tap cards to throw away — keep at least one (${discardPick.length}/${freeMax})`)
            : you.jailed
            ? L(locale, "Bị giam — không đánh được · kết thúc lượt để bỏ bài", "In jail — nothing can be played · end turn to discard")
            : L(locale, "Chạm để đánh · giữ để xem lá", "Tap to play · hold to read")}
        </div>
      )}
    </div>
  );
}
