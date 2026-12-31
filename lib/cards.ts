// Bang! card catalog + deck builder.
//
// Each card type carries an explicit `spec` per printed set listing the exact cards it
// contributes (suit + rank), transcribed from the published card-value list. Range
// notation like "2D-AD" mirrors the source and expands over the rank order
// 2,3,…,10,J,Q,K,A (Ace high within ranges; stored as rank 1).
//
// Dodge City deviates from the publisher's list in ONE place: it prints Whisky as Q♦,
// which Pony Express already holds. Q♥ is the value that leaves no duplicate and balances
// the suits — see plans/260902-1204-dodge-city-expansion/card-spec.md.

import { CARD_ART, CARD_PHOTO } from "./cardArt";

export type Suit = "spades" | "hearts" | "diamonds" | "clubs";

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

const SUIT_LETTER: Record<string, Suit> = {
  S: "spades",
  C: "clubs",
  H: "hearts",
  D: "diamonds",
};

// Rank order used when expanding a "start-end" range (Ace high).
const RANK_SEQ = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];

// Face-card letters <-> numeric rank (number ranks map to themselves).
const FACE_RANK: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 };
const RANK_FACE: Record<number, string> = { 1: "A", 11: "J", 12: "Q", 13: "K" };

export function rankLabel(rank: number): string {
  return RANK_FACE[rank] ?? String(rank);
}

// How a card is used:
//  - brown: played for a one-shot effect, then discarded
//  - blue : played face-up in front of a player, stays in play
//  - gun  : a blue card occupying the single weapon slot (sets base range)
//  - green: đặt trước mặt như blue, nhưng KHÔNG dùng được trong chính lượt vừa đánh ra;
//           lượt sau kích hoạt MỘT lần rồi bỏ. Blue nằm mãi và tự phát huy; green nằm
//           chờ một lần rồi biến mất.
export type CardKind = "brown" | "blue" | "gun" | "green";

// Who a card may be aimed at. Data, not code: the engine validates plays against
// this AND publishes the resolved list of legal target ids in the view, so the UI
// cannot disagree with the rules it is drawing crosshairs for.
export interface TargetRule {
  self?: boolean; // may be aimed at yourself (Phá Bài, to bin your own card)
  maxDistance?: number | "range"; // "range" = the actor's weapon range
  needsCards?: boolean; // the target must hold or have something to take
  notSheriff?: boolean; // Nhà Tù
  notAlreadyHolding?: boolean; // Nhà Tù: not on someone already jailed
  shoots?: boolean; // counts as a shot, so Truce protects the Sheriff from it
}

// Which printed box something came out of. Not cards only — characters carry it too
// (see Character.set), because the room toggle has to hold back both at once.
export type GameSet = "base" | "dodgeCity";

// Which sets a room is playing with. `base` is always in — it is the game.
export interface DeckSets {
  dodgeCity?: boolean;
}

export interface CardSetEntry {
  count: number; // copies this set contributes (sanity check against `spec`)
  spec: string; // exact card values, e.g. "AS 2D-AD 2C-9C QH-AH"
}

type CardSetMap = Record<GameSet, CardSetEntry>;

export interface CardDef {
  id: string; // stable slug
  it: string; // Italian name (as printed)
  name: string; // Tên tiếng Việt hiển thị trên bàn & lịch sử
  kind: CardKind;
  sets: Partial<CardSetMap>; // copies contributed per printed set
  range?: number; // weapon range (guns only)
  effect: string;
  target?: TargetRule; // present only for cards that are aimed at somebody
  notes?: string[];
  // Lá này dùng thay cho lá nào. Data chứ không phải một nhánh `if (defId === "dodge")`
  // trong engine — Dodge mang ký hiệu Mancato! và bộ mở rộng sau còn thêm nữa.
  countsAs?: string;
  // Green dùng trong lượt mình (kích hoạt như một lá bài), hay dùng ngoài lượt (nó mang
  // ký hiệu Mancato! và trả lời một cửa phản ứng).
  greenUse?: "turn" | "reaction";
  // Rút thêm bao nhiêu lá SAU khi lá này đã phát huy tác dụng.
  drawOnUse?: number;
  // Số lá PHẢI bỏ thêm khỏi tay để đánh được lá này.
  costDiscard?: number;
  seenFartherBy?: number; // others see the holder this much farther away (Ngựa Hoang, Nơi Ẩn Nấp)
  seesCloserBy?: number; // the holder sees everyone this much closer (Ống Ngắm, Ống Nhòm)
}

export const CARD_DEFS: CardDef[] = [
  { id: "bang", it: "Bang!", name: "Bắn!", kind: "brown",
    sets: {
      base: { count: 25, spec: "AS 2D-AD 2C-9C QH-AH" },
      dodgeCity: { count: 4, spec: "8S 5C 6C KC" },
    },
    effect: "Bắn 1 mục tiêu trong tầm bắn của bạn.",
    target: { maxDistance: "range", shoots: true } },
  { id: "missed", it: "Mancato!", name: "Né!", kind: "brown",
    sets: {
      base: { count: 12, spec: "10C-AC 2S-8S" },
      dodgeCity: { count: 1, spec: "8D" },
    },
    effect: "Hủy hiệu ứng của một lá Bắn! nhắm vào bạn.",
    notes: ["Không dùng được trong Đấu Súng."] },
  { id: "beer", it: "Birra", name: "Bia", kind: "brown",
    sets: {
      base: { count: 6, spec: "6H-JH" },
      dodgeCity: { count: 2, spec: "6H 6S" },
    },
    effect: "Hồi 1 máu.",
    notes: [
      "Thuốc Nổ: nếu sắp nhận sát thương chí mạng từ Thuốc Nổ, có thể hủy toàn bộ bằng 1 Bia, về 1 máu.",
      "Luật 3: có thể dùng Bia để tự cứu khỏi sát thương chí mạng, kể cả khi mất hơn 1 máu.",
    ] },
  { id: "cat-balou", it: "Cat Balou", name: "Phá Bài", kind: "brown",
    sets: {
      base: { count: 4, spec: "KH 9D-JD" },
      dodgeCity: { count: 1, spec: "8C" },
    },
    effect: "Buộc 1 người chơi bất kỳ (mọi khoảng cách) phải bỏ 1 lá bài.",
    target: { self: true, needsCards: true },
    notes: [
      "Có thể dùng lên chính mình để bỏ 1 lá cụ thể trên tay hoặc trên bàn.",
      "Bạn quyết định bỏ từ tay hay trên bàn, nhưng không chỉ định lá cụ thể của người khác.",
    ] },
  { id: "panic", it: "Panico!", name: "Hoảng Loạn!", kind: "brown",
    sets: {
      base: { count: 4, spec: "JH QH AH 8D" },
      dodgeCity: { count: 1, spec: "JH" },
    },
    effect: "Rút 1 lá bài từ một người chơi ở khoảng cách 1.",
    target: { maxDistance: 1, needsCards: true },
    notes: [
      "Không được cộng tầm từ súng; nhưng các lá tăng tầm (Ống Ngắm...) thì có áp dụng.",
      "Có thể dùng Hoảng Loạn! để nhặt 1 lá trên bàn của chính mình.",
    ] },
  { id: "duel", it: "Duello", name: "Đấu Súng", kind: "brown",
    sets: { base: { count: 3, spec: "QD JS 8C" } },
    effect: "Mục tiêu bỏ 1 Bắn!, rồi tới bạn, luân phiên. Ai không bỏ được Bắn! trước thì mất 1 máu.",
    target: {},
    notes: ["Luật 5"] },
  { id: "general-store", it: "Emporio", name: "Tạp Hóa", kind: "brown",
    sets: {
      base: { count: 2, spec: "9C QS" },
      dodgeCity: { count: 1, spec: "AS" },
    },
    effect: "Lật số lá bằng số người chơi. Mỗi người lần lượt rút 1 lá." },
  { id: "indians", it: "Indiani!", name: "Thổ Dân!", kind: "brown",
    sets: {
      base: { count: 2, spec: "KD AD" },
      dodgeCity: { count: 1, spec: "5D" },
    },
    effect: "Tất cả người chơi khác phải bỏ 1 Bắn! hoặc mất 1 máu." },
  { id: "stagecoach", it: "Diligenza", name: "Xe Ngựa", kind: "brown",
    sets: { base: { count: 2, spec: "9S 9S" } },
    effect: "Rút 2 lá bài." },
  { id: "wells-fargo", it: "Wells Fargo", name: "Xe Tiền", kind: "brown",
    sets: { base: { count: 1, spec: "3H" } },
    effect: "Rút 3 lá bài." },
  { id: "gatling", it: "Gatling", name: "Súng Máy", kind: "brown",
    sets: { base: { count: 1, spec: "10H" } },
    effect: "Bắn vào TẤT CẢ người chơi khác.",
    notes: ["Luật 5", "Mọi người chịu ảnh hưởng của vũ khí/nhân vật/vật phẩm tác động lên lá Bắn! của bạn."] },
  { id: "saloon", it: "Saloon", name: "Quán Rượu", kind: "brown",
    sets: { base: { count: 1, spec: "5H" } },
    effect: "Tất cả người chơi (kể cả bạn) hồi 1 máu.",
    notes: ["Luật 3"] },

  // ── Dodge City, bài nâu mới ──
  { id: "punch", it: "Pugno", name: "Đấm Thẳng", kind: "brown",
    sets: { dodgeCity: { count: 1, spec: "10S" } },
    effect: "Như một lá Bắn! nhắm người ở khoảng cách 1.",
    target: { maxDistance: 1, shoots: true },
    notes: [
      "Luật 5: không tiêu hạn mức Bắn!/lượt.",
      "Súng KHÔNG cộng tầm cho lá này; nhưng lá tăng tầm (Ống Ngắm/Ống Nhòm) thì có — y hệt Hoảng Loạn!.",
    ] },
  { id: "dodge", it: "Schivata", name: "Né Đòn", kind: "brown",
    sets: { dodgeCity: { count: 2, spec: "7D KH" } },
    countsAs: "missed",
    drawOnUse: 1,
    effect: "Tính như một lá Né!, rồi rút 1 lá.",
    notes: ["Rút SAU khi đã tính là Né!."] },
  { id: "whisky", it: "Whisky", name: "Rượu Mạnh", kind: "brown",
    sets: { dodgeCity: { count: 1, spec: "QH" } },
    costDiscard: 1,
    effect: "Bỏ thêm 1 lá trên tay, rồi tự hồi 2 máu.",
    notes: ["Luật 3"] },
  { id: "tequila", it: "Tequila", name: "Rượu Cay", kind: "brown",
    sets: { dodgeCity: { count: 1, spec: "9C" } },
    costDiscard: 1,
    effect: "Bỏ thêm 1 lá trên tay, rồi 1 người chơi bất kỳ hồi 1 máu.",
    target: { self: true },
    notes: ["Luật 3", "Được chọn chính mình. Mọi khoảng cách."] },
  { id: "brawl", it: "Rissa", name: "Ẩu Đả", kind: "brown",
    sets: { dodgeCity: { count: 1, spec: "JS" } },
    costDiscard: 1,
    effect: "Bỏ thêm 1 lá trên tay, rồi mọi người chơi khác bỏ 1 lá.",
    notes: ["Bạn chọn bỏ từ tay hay trên bàn cho TỪNG người, y như Phá Bài."] },
  { id: "rag-time", it: "Rag Time", name: "Trộm Bài", kind: "brown",
    sets: { dodgeCity: { count: 1, spec: "9H" } },
    costDiscard: 1,
    effect: "Bỏ thêm 1 lá trên tay, rồi lấy 1 lá của một người chơi bất kỳ.",
    target: { self: true, needsCards: true },
    notes: ["Mọi khoảng cách."] },
  { id: "springfield", it: "Springfield", name: "Súng Trường Xa", kind: "brown",
    sets: { dodgeCity: { count: 1, spec: "KS" } },
    costDiscard: 1,
    effect: "Bỏ thêm 1 lá trên tay, rồi bắn một lá Bắn! vào một người chơi bất kỳ.",
    target: { shoots: true },
    notes: ["Luật 5: không tiêu hạn mức Bắn!/lượt.", "Mọi khoảng cách. Thùng Gỗ và Né! vẫn chống được."] },

  // ── Dodge City, bài xanh lá ──
  // Đặt trước mặt, lượt sau mới kích hoạt được, dùng xong bỏ. Luật 4 nằm trên tất cả.
  { id: "buffalo-rifle", it: "Fucile da Caccia", name: "Súng Săn Trâu", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "QC" } },
    greenUse: "turn",
    effect: "Bắn một lá Bắn! vào một người bất kỳ, mọi khoảng cách.",
    target: { shoots: true },
    notes: ["Luật 4 + Luật 5: không tiêu hạn mức Bắn!/lượt."] },
  { id: "can-can", it: "Can Can", name: "Phá Trang Bị", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "JC" } },
    greenUse: "turn",
    effect: "Buộc một người bất kỳ bỏ 1 lá, mọi khoảng cách.",
    target: { self: true, needsCards: true },
    notes: ["Luật 4"] },
  { id: "canteen", it: "Borraccia", name: "Bình Nước", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "7H" } },
    greenUse: "turn",
    effect: "Hồi 1 máu.",
    notes: ["Luật 3 + Luật 4"] },
  { id: "conestoga", it: "Conestoga", name: "Xe Mui Bạt", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "9D" } },
    greenUse: "turn",
    effect: "Lấy 1 lá của một người bất kỳ, mọi khoảng cách.",
    target: { self: true, needsCards: true },
    notes: ["Luật 4"] },
  { id: "derringer", it: "Derringer", name: "Súng Bỏ Túi", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "7S" } },
    greenUse: "turn",
    drawOnUse: 1,
    effect: "Bắn một lá Bắn! vào người ở khoảng cách 1, rồi rút 1 lá.",
    target: { maxDistance: 1, shoots: true },
    notes: ["Luật 4 + Luật 5"] },
  { id: "howitzer", it: "Howitzer", name: "Đại Bác", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "9S" } },
    greenUse: "turn",
    effect: "Bắn vào TẤT CẢ người chơi khác.",
    notes: ["Luật 4 + Luật 5. Giống hệt Súng Máy."] },
  { id: "knife", it: "Pugnale", name: "Dao Găm", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "8H" } },
    greenUse: "turn",
    effect: "Bắn một lá Bắn! vào người ở khoảng cách 1.",
    target: { maxDistance: 1, shoots: true },
    notes: ["Luật 4 + Luật 5"] },
  { id: "pepperbox", it: "Pepperbox", name: "Súng Ổ Quay", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "AH" } },
    greenUse: "turn",
    effect: "Bắn một lá Bắn! trong tầm súng BÌNH THƯỜNG của bạn.",
    target: { maxDistance: "range", shoots: true },
    notes: ["Luật 4 + Luật 5.", "KHÔNG phải vô hạn tầm — giá trị nằm ở chỗ nó không tốn lá Bắn! trên tay."] },
  { id: "pony-express", it: "Pony Express", name: "Thư Tốc Hành", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "QD" } },
    greenUse: "turn",
    effect: "Rút 3 lá.",
    notes: ["Luật 4"] },

  // Bốn lá mang ký hiệu Mancato!: dùng NGOÀI lượt, từ trên bàn.
  { id: "bible", it: "Bibbia", name: "Kinh Thánh", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "10H" } },
    greenUse: "reaction",
    countsAs: "missed",
    drawOnUse: 1,
    effect: "Tính như một lá Né!, rồi rút 1 lá.",
    notes: ["Luật 4"] },
  { id: "iron-plate", it: "Placca di Ferro", name: "Áo Giáp Sắt", kind: "green",
    sets: { dodgeCity: { count: 2, spec: "AD QS" } },
    greenUse: "reaction",
    countsAs: "missed",
    effect: "Tính như một lá Né!.",
    notes: ["Luật 2 + Luật 4"] },
  { id: "sombrero", it: "Sombrero", name: "Mũ Rộng Vành", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "7C" } },
    greenUse: "reaction",
    countsAs: "missed",
    effect: "Tính như một lá Né!.",
    notes: ["Luật 4"] },
  { id: "ten-gallon-hat", it: "Cappello a 10 Galloni", name: "Mũ Cao Bồi", kind: "green",
    sets: { dodgeCity: { count: 1, spec: "JD" } },
    greenUse: "reaction",
    countsAs: "missed",
    effect: "Tính như một lá Né!.",
    notes: ["Luật 4"] },

  { id: "mustang", it: "Mustang", name: "Ngựa Hoang", kind: "blue",
    sets: {
      base: { count: 2, spec: "8H 9H" },
      dodgeCity: { count: 1, spec: "5H" },
    },
    seenFartherBy: 1,
    effect: "Người khác thấy bạn ở khoảng cách +1." },
  { id: "hideout", it: "Riparo", name: "Nơi Ẩn Nấp", kind: "blue",
    sets: { dodgeCity: { count: 1, spec: "KD" } },
    seenFartherBy: 1,
    effect: "Người khác thấy bạn ở khoảng cách +1.",
    notes: ["Cộng dồn với Ngựa Hoang và với Paul Regret."] },
  { id: "scope", it: "Mirino", name: "Ống Ngắm", kind: "blue",
    sets: { base: { count: 1, spec: "AS" } },
    seesCloserBy: 1,
    effect: "Bạn thấy người khác ở khoảng cách −1." },
  { id: "binocular", it: "Binocolo", name: "Ống Nhòm", kind: "blue",
    sets: { dodgeCity: { count: 1, spec: "10D" } },
    seesCloserBy: 1,
    effect: "Bạn thấy người khác ở khoảng cách −1.",
    notes: ["Cộng dồn với Ống Ngắm và với Rose Doolan."] },
  { id: "barrel", it: "Barile", name: "Thùng Gỗ", kind: "blue",
    sets: {
      base: { count: 2, spec: "QS KS" },
      dodgeCity: { count: 1, spec: "AC" },
    },
    effect: "Lật bài ra Cơ (♥) thì coi như Né!.",
    notes: ["Tính là 1 Né! cho các hiệu ứng liên quan. Không được lật bài hai lần.", "Luật 2"] },
  { id: "jail", it: "Prigione", name: "Nhà Tù", kind: "blue",
    sets: { base: { count: 3, spec: "JS 4H 10S" } },
    effect: "Lật bài ra Cơ (♥): bỏ Nhà Tù và chơi bình thường. Ngược lại bỏ Nhà Tù và mất lượt.",
    target: { notSheriff: true, notAlreadyHolding: true },
    notes: ["Không dùng lên Cảnh Sát Trưởng.", "Nếu được đi lượt tiếp ngay, có thể đi."] },
  { id: "dynamite", it: "Dinamite", name: "Thuốc Nổ", kind: "blue",
    sets: {
      base: { count: 1, spec: "2H" },
      dodgeCity: { count: 1, spec: "10C" },
    },
    effect: "Lật bài ra [2–9] Bích (♠): mất 3 máu. Ngược lại chuyển Thuốc Nổ sang người bên trái.",
    notes: [
      "Thứ tự xử lý: Thuốc Nổ > Nhà Tù > Rattlesnake > Bomb.",
      "Luật 2: nếu người bên trái đã có Thuốc Nổ thì không chuyển sang họ.",
    ] },
  { id: "volcanic", it: "Volcanic", name: "Súng Liên Thanh", kind: "gun",
    sets: { base: { count: 2, spec: "10S 10C" } }, range: 1,
    effect: "Có thể chơi bao nhiêu lá Bắn! tùy thích. Tầm bắn cơ bản 1.",
    notes: ["Luật 6"] },
  { id: "schofield", it: "Schofeld", name: "Súng Ngắn", kind: "gun",
    sets: { base: { count: 3, spec: "JC QC KS" } }, range: 2,
    effect: "Tầm bắn cơ bản 2.", notes: ["Luật 6"] },
  { id: "remington", it: "Remington", name: "Súng Trường", kind: "gun",
    sets: {
      base: { count: 1, spec: "KC" },
      dodgeCity: { count: 1, spec: "6D" },
    }, range: 3,
    effect: "Tầm bắn cơ bản 3.", notes: ["Luật 6"] },
  { id: "rev-carabine", it: "Rev. Carabine", name: "Súng Cạc-bin", kind: "gun",
    sets: {
      base: { count: 1, spec: "AC" },
      dodgeCity: { count: 1, spec: "5S" },
    }, range: 4,
    effect: "Tầm bắn cơ bản 4.", notes: ["Luật 6"] },
  { id: "winchester", it: "Winchester", name: "Súng Bắn Tỉa", kind: "gun",
    sets: { base: { count: 1, spec: "8S" } }, range: 5,
    effect: "Tầm bắn cơ bản 5.", notes: ["Luật 6"] },
];

export const CARD_DEF_BY_ID: Record<string, CardDef> = Object.fromEntries(
  CARD_DEFS.map((d) => [d.id, d])
);

export const CARD_FALLBACK_GLYPH: Record<string, string> = {
  bang: "💥",
  missed: "🛡️",
  beer: "🍺",
  "cat-balou": "✋",
  panic: "🤏",
  duel: "⚔️",
  "general-store": "🏪",
  indians: "🏹",
  stagecoach: "🚚",
  "wells-fargo": "💰",
  gatling: "🔥",
  saloon: "🍻",
  mustang: "🐎",
  scope: "🔭",
  binocular: "🔭",
  hideout: "🌵",
  barrel: "🛢️",
  jail: "⛓️",
  dynamite: "🧨",
  volcanic: "🔫",
  schofield: "🔫",
  remington: "🔫",
  "rev-carabine": "🔫",
  winchester: "🔫",
};

const CARD_VECTOR_ART: Record<string, string> = CARD_ART;

const CARD_PHOTO_ART: Record<string, string> = CARD_PHOTO;

// The art sources for a card, best first. Renderers walk this list and drop to
// the next entry whenever one fails to load (missing file, decode error), so a
// half-finished illustration set never leaves an empty card face.
export function cardArtSources(defId: string): string[] {
  return [CARD_PHOTO_ART[defId], CARD_VECTOR_ART[defId]].filter(Boolean) as string[];
}

// Illustrations under public/cards/ are pre-padded to roughly the art panel's
// aspect (see scripts/import-card-art.sh), so they fill it edge to edge with no
// visible letterbox band; the vector art (data URIs) is letterboxed instead.
export function cardArtFillsPanel(src: string | undefined): boolean {
  return !!src && !src.startsWith("data:");
}

// --- spec parsing ---

function parseCardToken(tok: string): { suit: Suit; rank: number } {
  const suit = SUIT_LETTER[tok.slice(-1)];
  const rankStr = tok.slice(0, -1);
  const rank = FACE_RANK[rankStr] ?? parseInt(rankStr, 10);
  if (!suit || Number.isNaN(rank)) throw new Error(`Bad card token: ${tok}`);
  return { suit, rank };
}

// Expand one spec token: a single card ("AS") or an inclusive range ("2D-AD").
function expandToken(tok: string): { suit: Suit; rank: number }[] {
  if (!tok.includes("-")) return [parseCardToken(tok)];
  const [a, b] = tok.split("-");
  const start = parseCardToken(a);
  const end = parseCardToken(b);
  if (start.suit !== end.suit) throw new Error(`Range spans suits: ${tok}`);
  const i0 = RANK_SEQ.indexOf(start.rank);
  const i1 = RANK_SEQ.indexOf(end.rank);
  const out: { suit: Suit; rank: number }[] = [];
  for (let i = i0; i <= i1; i++) out.push({ suit: start.suit, rank: RANK_SEQ[i] });
  return out;
}

function parseSpec(spec: string): { suit: Suit; rank: number }[] {
  return spec.trim().split(/\s+/).flatMap(expandToken);
}

export interface Card {
  id: string; // unique instance id
  defId: string; // catalog slug
  name: string; // Tên tiếng Việt (denormalized cho client)
  suit: Suit;
  rank: number; // 1..13 (A=1, J=11, Q=12, K=13)
  playedBy?: string;
  playedOnTurn?: number;
}

function setsInPlay(sets?: DeckSets): GameSet[] {
  return sets?.dodgeCity ? ["base", "dodgeCity"] : ["base"];
}

export function buildDeck(sets?: DeckSets): Card[] {
  const deck: Card[] = [];
  let n = 0;
  for (const def of CARD_DEFS) {
    for (const set of setsInPlay(sets)) {
      const entry = def.sets[set];
      if (!entry) continue;
      const cards = parseSpec(entry.spec);
      if (cards.length !== entry.count) {
        throw new Error(`${def.id} (${set}): spec has ${cards.length} cards but count=${entry.count}`);
      }
      for (const c of cards) {
        deck.push({ id: `c${n++}`, defId: def.id, name: def.name, suit: c.suit, rank: c.rank });
      }
    }
  }
  return deck;
}
