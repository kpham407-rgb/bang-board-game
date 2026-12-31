"use client";

import { useState } from "react";
import { Character, LogEntry, PlayerPublic, PlayerView, ROLE_EMOJI } from "@/lib/types";
import { type Card } from "@/lib/cards";
import { L, roleLabel, useLocale } from "@/lib/i18n";
import { CharacterFace } from "./CharacterFace";
import { HandCard } from "./HandCard";
import { HpPips } from "./HpPips";
import type { VoicePresence } from "./VoiceChat";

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
    lines.push(vi ? "Không giới hạn số lá Bang! trong mỗi lượt." : "May play any number of Bang! cards per turn.");
  }
  if (e.missedNeededDelta) {
    lines.push(vi ? `Bang! của bạn cần thêm ${e.missedNeededDelta} lá Missed! để né.` : `Your Bang! requires +${e.missedNeededDelta} extra Missed!.`);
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
  if
