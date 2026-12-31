"use client";

import { useState } from "react";
import { Character, LogEntry, PlayerPublic, PlayerView, ROLE_EMOJI } from "@/lib/types";
import { type Card } from "@/lib/cards";
import { L, roleLabel, useLocale } from "@/lib/i18n";
import { CharacterFace } from "./CharacterFace";
import { HandCard } from "./HandCard";
import { HpPips } from "./HpPips";
import type { VoicePresence } from "./VoiceChat";
import { viCardName, viCheckKind } from "@/lib/cardVi";

function seatLayout(players: PlayerPublic[], youSeat: number) {
  const total = players.length;
  if (total <= 1) {
    return { left: [] as PlayerPublic[], top: [] as PlayerPublic[], right: [] as PlayerPublic[] };
  }
  const others: PlayerPublic[] = [];
  for (let i = 1; i < total; i++) {
    others.push(players[(youSeat + i) % total]);
  }
  if (others.length === 1) {
    return { left: [] as PlayerPublic[], top: [others[0]], right: [] as PlayerPublic[] };
  }
  if (others.length === 2) {
    return { left: [others[0]], top: [others[1]], right: [] as PlayerPublic[] };
  }
  if (others.length === 3) {
    return { left: [others[0]], top: [others[1]], right: [others[2]] };
  }
  if (others.length === 4) {
    return { left: [others[0]], top: [others[1], others[2]], right: [others[3]] };
  }
  if (others.length === 5) {
    return { left: [others[0]], top: [others[1], others[2], others[3]], right: [others[4]] };
  }
  if (others.length === 6) {
    return { left: [others[1], others[0]], top: [others[2], others[3]], right: [others[4], others[5]] };
  }
  return {
    left: [others[1], others[0]],
    top: [others[2], others[3], others[4]],
    right: [others[5], others[6]],
  };
}

function equipIcon(defId: string): string {
  const d = defId.toLowerCase();
  if (
    d.includes("volcanic") ||
    d.includes("schofield") ||
    d.includes("remington") ||
    d.includes("carabine") ||
    d.includes("winchester") ||
    d.includes("rifle") ||
    d.includes("pepperbox") ||
    d.includes("derringer") ||
    d.includes("howitzer")
  ) {
    return "🔫";
  }
  if (d.includes("barrel")) return "🛢️";
  if (d.includes("mustang") || d.includes("hideout") || d.includes("pony")) return "🐎";
  if (d.includes("scope") || d.includes("binocular")) return "🔭";
  if (d.includes("jail")) return "⛓️";
  if (d.includes("dynamite")) return "💣";
  if (d.includes("canteen") || d.includes("whisky") || d.includes("tequila")) return "🧪";
  return "🛡️";
}

function roleShort(role: PlayerPublic["role"]): string {
  if (!role) return "?";
  if (role === "sheriff") return "CST";
  if (role === "deputy") return "Phó";
  if (role === "outlaw") return "TP";
  return "PB";
}

function suitLabel(suit: string, vi: boolean): string {
  if (suit === "hearts") return vi ? "Cơ (♥)" : "Hearts (♥)";
  if (suit === "diamonds") return vi ? "Rô (♦)" : "Diamonds (♦)";
  if (suit === "clubs") return vi ? "Tép (♣)" : "Clubs (♣)";
  if (suit === "spades") return vi ? "Bích (♠)" : "Spades (♠)";
  return suit;
}

export function CharacterAbilityList({ c }: { c: Character }) {
  const locale = useLocale();
  const vi = locale === "vi";
  const e = c.effect;
  const lines: string[] = [];

  if (e.drawMode === "kit") {
    lines.push(vi ? "Rút bài: xem 3 lá đầu nọc, giữ 2 lá, đặt 1 lá lại." : "Draw: look at top 3, keep 2, put 1 back.");
  }
  if (e.drawMode === "jesse") {
    lines.push(vi ? "Rút bài: lá đầu tiên có thể rút mù từ tay người khác." : "Draw: may take the 1st card from another player's hand.");
  }
  if (e.drawMode === "pedro") {
    lines.push(vi ? "Rút bài: lá đầu tiên có thể lấy từ đỉnh chồng bỏ." : "Draw: may take the 1st card from the discard pile.");
  }
  if (e.drawMode === "blackjack") {
    lines.push(vi ? "Rút bài: lật lá thứ 2; nếu Cơ hoặc Rô thì rút thêm 1 lá." : "Draw: reveal 2nd card; if ♥/♦ draw 1 bonus card.");
  }
  if (e.drawMode === "noface") {
    lines.push(vi ? "Rút bài: rút 1 lá + 1 lá cho mỗi máu đã mất." : "Draw: draw 1 card + 1 per wound suffered.");
  }
  if (e.drawMode === "brennan") {
    lines.push(vi ? "Rút bài: lấy 1 lá đang bày trên bàn thay vì rút 2 lá." : "Draw: take 1 card in play instead of drawing 2.");
  }
  if (e.drawCountDelta) {
    lines.push(vi ? `Mỗi pha rút được thêm ${e.drawCountDelta} lá.` : `Draw +${e.drawCountDelta} extra card(s) in draw phase.`);
  }
  if (e.unlimitedBang) {
    lines.push(vi ? "Không giới hạn số lá Bắn! trong mỗi lượt." : "May play any number of Bang! cards per turn.");
  }
  if (e.missedNeededDelta) {
    lines.push(vi ? `Bắn! của bạn cần thêm ${e.missedNeededDelta} lá Missed! để né.` : `Your Bang! requires +${e.missedNeededDelta} extra Missed!.`);
  }
  if (e.useAs) {
    lines.push(vi ? `Có thể dùng ${e.useAs[0]} thay ${e.useAs[1]} và ngược lại.` : `May use ${e.useAs[0]} as ${e.useAs[1]} and vice versa.`);
  }
  if (e.anyAsMissed) {
    lines.push(vi ? "Có thể dùng bất kỳ lá nào trên tay như Missed!." : "May play any card in hand as Missed!.");
  }
  if (e.immuneSuit) {
    lines.push(vi ? `Miễn nhiễm lá chất ${suitLabel(e.immuneSuit, true)} do người khác đánh.` : `Unaffected by ${suitLabel(e.immuneSuit, false)} played by others.`);
  }
  if (e.extraBarrel) {
    lines.push(vi ? `Có sẵn ${e.extraBarrel} lần lật bài né như Barrel.` : `Has ${e.extraBarrel} built-in Barrel check(s).`);
  }
  if (e.distanceToDelta) {
    lines.push(vi ? `Người khác nhìn thấy bạn xa hơn ${e.distanceToDelta}.` : `Others see you at distance +${e.distanceToDelta}.`);
  }
  if (e.distanceSeenDelta) {
    lines.push(vi ? `Nhìn thấy người khác gần hơn ${e.distanceSeenDelta}.` : `See everyone at distance -${e.distanceSeenDelta}.`);
  }
  if (e.luckyDraw) {
    lines.push(vi ? "Mỗi lần Draw! được lật 2 lá và chọn lá có lợi hơn." : "On any Draw! check, flip 2 cards and pick one.");
  }
  if (e.handLimitOverride !== undefined) {
    lines.push(vi ? `Giới hạn bài trên tay cố định là ${e.handLimitOverride} lá.` : `Hand limit is always ${e.handLimitOverride} cards.`);
  }
  if (e.beerHealDelta) {
    lines.push(vi ? `Mỗi lá Beer hồi thêm ${e.beerHealDelta} máu.` : `Each Beer heals +${e.beerHealDelta} extra HP.`);
  }
  if (e.drawOnOutOfTurnPlay) {
    lines.push(vi ? "Chủ động bỏ/đánh bài ngoài lượt mình thì rút lại 1 lá." : "Draw 1 card whenever you play/discard outside your turn.");
  }
  if (e.suppressOthersEquip) {
    lines.push(vi ? "Trong lượt bạn, trang bị trước mặt người khác mất tác dụng." : "On your turn, other players' cards in play have no effect.");
  }
  if (e.copiesAnotherAbility) {
    lines.push(vi ? "Đầu lượt chọn 1 người còn sống để sao chép năng lực cả lượt." : "Start of turn: copy another living player's ability.");
  }
  if (e.healOnDeath) {
    lines.push(vi ? `Mỗi khi có ai đó chết, hồi ${e.healOnDeath} máu.` : `Whenever anyone dies, regain ${e.healOnDeath} HP.`);
  }
  if (e.drawOnDeath) {
    lines.push(vi ? `Mỗi khi có ai đó chết, rút ${e.drawOnDeath} lá.` : `Whenever anyone dies, draw ${e.drawOnDeath} cards.`);
  }
  if (e.drawOnDamage) {
    lines.push(vi ? "Mỗi máu bị mất được rút 1 lá bài từ nọc." : "Draw 1 card for each life point lost.");
  }
  if (e.stealOnDamage) {
    lines.push(vi ? "Mỗi máu bị mất được rút 1 lá từ tay kẻ tấn công." : "Steal 1 card from attacker for each life point lost.");
  }
  if (e.burnTwoToHeal) {
    lines.push(vi ? "Bỏ 2 lá bất kỳ để hồi 1 máu (kể cả ngoài lượt)." : "Discard 2 cards to regain 1 HP (any time).");
  }
  if (e.refillWhenEmpty) {
    lines.push(vi ? "Rút ngay 1 lá mỗi khi hết bài trên tay." : "Draw a card immediately whenever your hand is empty.");
  }
  if (e.inheritsDeadCards) {
    lines.push(vi ? "Nhận toàn bộ bài trên tay và bàn của người vừa chết." : "Take all cards of any eliminated player.");
  }
  if (e.loseLifeToDraw) {
    lines.push(vi ? "Tự mất 1 máu để rút 2 lá bài trong lượt." : "Lose 1 HP to draw 2 cards on your turn.");
  }
  if (e.burnTwoToShoot) {
    lines.push(vi ? "Bỏ 2 lá bất kỳ để bắn 1 lá Bắn! (1 lần/lượt)." : "Discard 2 cards to shoot a Bang! (once/turn).");
  }
  if (e.burnBlueToDraw) {
    lines.push(vi ? "Bỏ 1 lá xanh trên tay để rút 2 lá (2 lần/lượt)." : "Discard 1 blue card from hand to draw 2 (twice/turn).");
  }

  if (lines.length === 0) {
    return <p className="tqs-skill-line">{L(locale, "Nhân vật cơ bản.", "Standard character.")}</p>;
  }

  return (
    <div className="tqs-skill-list">
      {lines.map((line, i) => (
        <p key={i} className="tqs-skill-line">• {line}</p>
      ))}
    </div>
  );
}

function LastActionLine({ entry }: { entry?: LogEntry }) {
  const locale = useLocale();
  if (!entry) return null;
  const a = entry.a || "";
  const b = entry.b || "";
  const c = entry.card ? viCardName(entry.card) : "";
  let text = "";

  if (entry.kind === "turn") text = L(locale, `Đến lượt ${a}`, `${a}'s turn`);
  else if (entry.kind === "play") text = L(locale, `${a} đánh ${c}${b ? ` → ${b}` : ""}`, `${a} played ${c}${b ? ` → ${b}` : ""}`);
  else if (entry.kind === "hit") text = L(locale, `${b || a} mất ${entry.n ?? 1} máu`, `${b || a} lost ${entry.n ?? 1} HP`);
  else if (entry.kind === "heal") text = L(locale, `${a} hồi ${entry.n ?? 1} máu`, `${a} healed ${entry.n ?? 1} HP`);
  else if (entry.kind === "draw") text = L(locale, `${a} rút ${entry.n ?? 1} lá`, `${a} drew ${entry.n ?? 1}`);
  else if (entry.kind === "discard") text = L(locale, `${a} bỏ ${entry.n ?? 1} lá`, `${a} discarded ${entry.n ?? 1}`);
  else if (entry.kind === "react") text = L(locale, `${a} đỡ bằng ${c || "phản ứng"}`, `${a} reacted with ${c || "card"}`);
  else if (entry.kind === "death") text = L(locale, `${a} bị loại${entry.role ? ` (${roleLabel(locale, entry.role)})` : ""}`, `${a} eliminated${entry.role ? ` (${roleLabel(locale, entry.role)})` : ""}`);
  else if (entry.kind === "check") text = L(locale, `Lật bài ${viCheckKind(entry.checkKind)}: ${c}`, `Check ${entry.checkKind || ""}: ${c}`);
  else if (entry.kind === "ghost") text = L(locale, `${a} đứng dậy lượt ma`, `${a} takes a ghost turn`);
  else if (entry.kind === "surrender") text = L(locale, `${a} đầu hàng`, `${a} surrendered`);
  else if (entry.kind === "event") text = L(locale, `Sự kiện mới: ${entry.event || ""}`, `New event: ${entry.event || ""}`);

  if (!text) return null;
  return <div className="tqs-last-action">{text}</div>;
}

function HpColumn({ hp, maxHp }: { hp: number; maxHp: number }) {
  const total = Math.max(hp, maxHp, 0);
  const pips = [];
  for (let i = 0; i < total; i++) {
    pips.push(<span key={i} className={`tqs-hp-dot${i < hp ? " full" : ""}`} />);
  }
  return <div className="tqs-hp-col" title={`${hp}/${maxHp}`}>{pips}</div>;
}

export function Board2D({
  view,
  voicePresence,
  targetIds,
  pickOwnerIds,
  stealIds,
  brennanMode,
  canDraw,
  usableGreenIds,
  activeGreenId,
  tossEquipActive,
  onPickTarget,
  onPickCard,
  onDrawDeck,
  onSteal,
  onInspect,
  onInspectPlayer,
  onPressGreen,
  onTossEquip,
  onShowRole,
  onInspectSelfChar,
}: {
  view: PlayerView;
  voicePresence?: VoicePresence;
  targetIds: string[];
  pickOwnerIds: string[];
  stealIds: string[];
  brennanMode: boolean;
  canDraw: boolean;
  usableGreenIds: string[];
  activeGreenId: string | null;
  tossEquipActive: boolean;
  onPickTarget: (id: string) => void;
  onPickCard: (ownerId: string, cardId: string) => void;
  onDrawDeck: () => void;
  onSteal: (id: string) => void;
  onInspect: (card: Card) => void;
  onInspectPlayer: (p: PlayerPublic) => void;
  onPressGreen: (cardId: string) => void;
  onTossEquip: (cardId: string) => void;
  onShowRole: () => void;
  onInspectSelfChar: () => void;
}) {
  const locale = useLocale();
  const you = view.you;
  const [hovered, setHovered] = useState<PlayerPublic | null>(null);
  const layout = seatLayout(view.players, you.seat);
  const lastLog = view.log.length > 0 ? view.log[view.log.length - 1] : undefined;
  const turnPlayer = view.turnSeat != null ? view.players[view.turnSeat] : null;
  const selfCanPickEquip = pickOwnerIds.includes(you.id);
  const selfSpeaking = !!voicePresence?.speakingIds.includes(you.id);

  const renderSeat = (p: PlayerPublic) => {
    const isTarget = !brennanMode && targetIds.includes(p.id);
    const canPickEquip = pickOwnerIds.includes(p.id);
    const canSteal = stealIds.includes(p.id);
    const isDead = !p.alive && !p.ghost;
    const inVoice = !!voicePresence?.inVoiceIds.includes(p.id);
    const isSpeaking = !!voicePresence?.speakingIds.includes(p.id);
    const isPeerMuted = !!voicePresence?.mutedIds.includes(p.id);
    const cls = [
      "tqs-seat",
      p.isTurn ? "turn" : "",
      isTarget ? "targetable" : "",
      canSteal ? "stealable" : "",
      isDead ? "dead" : "",
      p.ghost ? "ghost" : "",
      isSpeaking ? "speaking" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const handleCardClick = () => {
      if (isTarget) return onPickTarget(p.id);
      if (canSteal) return onSteal(p.id);
      onInspectPlayer(p);
    };

    return (
      <div
        key={p.id}
        className={cls}
        onMouseEnter={() => setHovered(p)}
        onMouseLeave={() => setHovered((cur) => (cur?.id === p.id ? null : cur))}
        onClick={handleCardClick}
      >
        <div className="tqs-seat-head">
          <span className={`tqs-role-tag${p.role ? ` role-${p.role}` : ""}`}>
            {p.role ? `${ROLE_EMOJI[p.role]} ${roleShort(p.role)}` : "?"}
          </span>
          <span className="tqs-seat-name" title={p.name}>
            {p.name}
          </span>
          {inVoice && (
            <span
              className={`tqs-voice-icon${isSpeaking ? " on" : ""}${isPeerMuted ? " muted" : ""}`}
              title={
                isPeerMuted
                  ? L(locale, "Đã tắt tiếng", "Muted")
                  : isSpeaking
                  ? L(locale, "Đang nói", "Speaking")
                  : L(locale, "Đang trong voice", "In voice")
              }
            >
              {isPeerMuted ? "🔇" : isSpeaking ? "🎙️" : "🎧"}
            </span>
          )}
          {!p.connected && !p.isBot && (
            <span className="tqs-conn-off" title={L(locale, "Mất kết nối", "Disconnected")}>
              !
            </span>
          )}
        </div>

        <div className="tqs-seat-body">
          <div className="tqs-seat-portrait">
            {p.character ? (
              <CharacterFace c={p.character} />
            ) : (
              <div className="tqs-portrait-empty">?</div>
            )}

            {isTarget && (
              <div className="tqs-target-overlay">
                <span>🎯</span>
              </div>
            )}

            {canSteal && !isTarget && (
              <button
                type="button"
                className="tqs-steal-pill"
                onClick={(e) => {
                  e.stopPropagation();
                  onSteal(p.id);
                }}
              >
                {L(locale, "Rút 1 lá", "Steal 1")}
              </button>
            )}

            {isDead && (
              <div className="tqs-status-stamp dead">
                <span>{L(locale, "ĐÃ LOẠI", "OUT")}</span>
                {p.role && (
                  <small>{ROLE_EMOJI[p.role]} {roleLabel(locale, p.role)}</small>
                )}
              </div>
            )}

            {p.ghost && (
              <div className="tqs-status-stamp ghost">
                <span>👻 {L(locale, "LƯỢT MA", "GHOST")}</span>
              </div>
            )}
          </div>

          <HpColumn hp={p.hp} maxHp={p.maxHp} />
        </div>

        <div className="tqs-seat-meta-row">
          <span
            className={`tqs-hand-pill${canSteal ? " glow" : ""}`}
            title={L(locale, "Số lá trên tay", "Cards in hand")}
          >
            🃏 {L(locale, `${p.handCount} lá`, `${p.handCount}`)}
          </span>
          {p.distance !== null && (
            <span className="tqs-dist-pill" title={L(locale, "Khoảng cách", "Distance")}>
              ↔ {p.distance}
            </span>
          )}
        </div>

        {p.equipment.length > 0 && (
          <div className="tqs-equip-mini-list">
            {p.equipment.map((eq) => (
              <button
                key={eq.id}
                type="button"
                className={`tqs-equip-mini${canPickEquip ? " pickable" : ""}`}
                title={viCardName(eq.defId, eq.name)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (canPickEquip) onPickCard(p.id, eq.id);
                  else onInspect(eq);
                }}
              >
                <span>{equipIcon(eq.defId)}</span>
                <span className="tqs-equip-text">{viCardName(eq.defId, eq.name)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const selfSlots = Math.max(4, you.equipment.length);
  const emptySelfSlots = selfSlots - you.equipment.length;

  return (
    <div className="tqs-board">
      <div className="tqs-watermark" aria-hidden="true">
        <svg viewBox="0 0 240 240" width="420" height="420">
          <circle cx="120" cy="120" r="106" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="8 6" />
          <circle cx="120" cy="120" r="88" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <polygon
            points="120,26 144,92 214,92 157,132 179,198 120,158 61,198 83,132 26,92 96,92"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <circle cx="120" cy="26" r="6" fill="currentColor" />
          <circle cx="214" cy="92" r="6" fill="currentColor" />
          <circle cx="179" cy="198" r="6" fill="currentColor" />
          <circle cx="61" cy="198" r="6" fill="currentColor" />
          <circle cx="26" cy="92" r="6" fill="currentColor" />
        </svg>
      </div>

      {/* Thanh thông tin mảnh trên cùng */}
      <div className="tqs-topbar">
        <div className="tqs-topbar-spacer" />
        <div className="tqs-topbar-center">
          <span>{L(locale, `Bài còn: ${view.deckCount}`, `Deck: ${view.deckCount}`)}</span>
          <span className="tqs-sep">·</span>
          <span>{L(locale, `Chồng bỏ: ${view.discardCount}`, `Discard: ${view.discardCount}`)}</span>
          <span className="tqs-sep">·</span>
          <span>{L(locale, `Lượt ${view.turnCounter}`, `Turn ${view.turnCounter}`)}</span>
          {turnPlayer && (
            <>
              <span className="tqs-sep">·</span>
              <span className="tqs-turn-pill">{turnPlayer.name}</span>
            </>
          )}
        </div>
        <div className="tqs-topbar-right">
          <span className="tqs-room-chip">#{view.code}</span>
        </div>
      </div>

      {/* Bàn chính: Trái — Giữa — Phải */}
      <div className="tqs-arena">
        <div className="tqs-col-side left">
          {layout.left.map(renderSeat)}
        </div>

        <div className="tqs-center-col">
          <div className="tqs-top-row">
            {layout.top.map(renderSeat)}
          </div>

          <div className="tqs-playfield">
            <div className="tqs-piles">
              <button
                type="button"
                className={`tqs-deck${canDraw ? " drawable" : ""}`}
                onClick={() => {
                  if (canDraw) onDrawDeck();
                }}
                disabled={!canDraw}
                title={canDraw ? L(locale, "Bấm để rút bài", "Click to draw") : L(locale, "Chồng bài rút", "Draw deck")}
              >
                <span className="tqs-deck-star">★</span>
                <span className="tqs-deck-count">{view.deckCount}</span>
                {canDraw && <span className="tqs-deck-cta">{L(locale, "Rút bài", "Draw")}</span>}
              </button>

              <div className="tqs-discard-slot">
                {view.topDiscard ? (
                  <div
                    className="tqs-discard-card"
                    onClick={() => onInspect(view.topDiscard!)}
                    title={L(locale, "Bấm xem lá vừa đánh", "Click to inspect")}
                  >
                    <HandCard
                      card={view.topDiscard}
                      canInteract={false}
                      entering={false}
                      selected={false}
                      onTap={() => onInspect(view.topDiscard!)}
                      onInspect={() => onInspect(view.topDiscard!)}
                    />
                  </div>
                ) : (
                  <div className="tqs-discard-empty">
                    {L(locale, "Trống", "Empty")}
                  </div>
                )}
                <span className="tqs-pile-label">
                  {L(locale, `Bỏ (${view.discardCount})`, `Discard (${view.discardCount})`)}
                </span>
              </div>
            </div>

            <LastActionLine entry={lastLog} />
          </div>
        </div>

        <div className="tqs-col-side right">
          {layout.right.map(renderSeat)}
        </div>
      </div>

      {/* Khung xem kỹ năng khi rê chuột vào đối thủ */}
      {hovered && hovered.character && (
        <div className="tqs-hover-panel">
          <div className="tqs-hover-head">
            <div className="tqs-hover-title">
              <strong>{hovered.character.name}</strong>
              <span>
                {hovered.name} · {hovered.hp}/{hovered.maxHp} HP
                {hovered.role ? ` · ${ROLE_EMOJI[hovered.role]} ${roleLabel(locale, hovered.role)}` : ""}
              </span>
            </div>
          </div>
          <CharacterAbilityList c={hovered.character} />
        </div>
      )}

      {/* Khu của bạn ở cạnh dưới (3 cột: Hồ sơ | Bài trên tay | Cột trang bị) */}
      <div className="tqs-bottom-dock">
        <div className="tqs-self-panel">
          <div
            className={`tqs-self-portrait${selfSpeaking ? " speaking" : ""}`}
            onClick={onInspectSelfChar}
            title={L(locale, "Xem kỹ năng nhân vật", "View character ability")}
          >
            {you.character ? (
              <CharacterFace c={you.character} />
            ) : (
              <div className="tqs-portrait-empty">?</div>
            )}
          </div>
          <div className="tqs-self-meta">
            <button type="button" className="tqs-self-role" onClick={onShowRole}>
              {you.role ? `${ROLE_EMOJI[you.role]} ${roleLabel(locale, you.role)}` : "?"} ⓘ
            </button>
            <div className="tqs-self-hp">
              <HpPips hp={you.hp} maxHp={you.maxHp} />
              <span>{you.hp}/{you.maxHp}</span>
            </div>
            <div className="tqs-stats-grid">
              <div>
                <small>{L(locale, "Tầm bắn", "Range")}</small>
                <strong>{you.range}</strong>
              </div>
              <div>
                <small>{L(locale, "Bài tay", "Hand")}</small>
                <strong>{you.hand.length}/{you.handLimit}</strong>
              </div>
              <div>
                <small>{L(locale, "Bắn!", "Bang!")}</small>
                <strong>{you.character?.effect.unlimitedBang ? "∞" : you.canBang ? L(locale, "Còn", "Yes") : L(locale, "Hết", "No")}</strong>
              </div>
              <div>
                <small>{L(locale, "Thắng", "Wins")}</small>
                <strong>{you.wins}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="tqs-hand-space" />

        <div className="tqs-self-equip">
          <div className="tqs-equip-title">{L(locale, "Trang bị", "Equipment")}</div>
          <div className="tqs-equip-stack">
            {you.equipment.map((eq) => {
              const isGreenReady = usableGreenIds.includes(eq.id);
              const isGreenActive = activeGreenId === eq.id;
              return (
                <button
                  key={eq.id}
                  type="button"
                  className={[
                    "tqs-equip-slot",
                    isGreenReady ? "usable" : "",
                    isGreenActive ? "active" : "",
                    selfCanPickEquip || tossEquipActive ? "pickable" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    if (tossEquipActive) return onTossEquip(eq.id);
                    if (selfCanPickEquip) return onPickCard(you.id, eq.id);
                    if (isGreenReady) return onPressGreen(eq.id);
                    onInspect(eq);
                  }}
                >
                  <span>{equipIcon(eq.defId)}</span>
                  <span className="tqs-equip-text">{viCardName(eq.defId, eq.name)}</span>
                  {isGreenReady && <em className="tqs-use-tag">{L(locale, "Dùng", "Use")}</em>}
                </button>
              );
            })}
            {Array.from({ length: emptySelfSlots }).map((_, i) => (
              <div key={`empty-${i}`} className="tqs-equip-slot empty" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
