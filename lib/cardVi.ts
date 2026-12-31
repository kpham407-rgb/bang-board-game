type StringMap = Record<string, string>;

const CARD_VI: StringMap = {
  // Bộ cơ bản (Base Game)
  bang: "Bắn!",
  missed: "Né!",
  beer: "Bia",
  panic: "Hoảng Loạn!",
  "cat-balou": "Phá Bài",
  stagecoach: "Xe Ngựa",
  "wells-fargo": "Xe Tiền",
  "general-store": "Tạp Hóa",
  duel: "Đấu Súng",
  indians: "Thổ Dân!",
  gatling: "Súng Máy",
  saloon: "Quán Rượu",
  barrel: "Thùng Gỗ",
  mustang: "Ngựa Hoang",
  scope: "Ống Ngắm",
  jail: "Nhà Tù",
  dynamite: "Thuốc Nổ",
  volcanic: "Súng Liên Thanh",
  schofield: "Súng Ngắn",
  remington: "Súng Trường",
  "rev-carabine": "Súng Cạc-bin",
  carabine: "Súng Cạc-bin",
  winchester: "Súng Bắn Tỉa",

  // Bộ mở rộng Dodge City
  pepperbox: "Súng Ổ Quay",
  derringer: "Súng Bỏ Túi",
  howitzer: "Đại Bác",
  "buffalo-rifle": "Súng Săn Trâu",
  "iron-plate": "Áo Giáp Sắt",
  sombrero: "Mũ Rộng Vành",
  "ten-gallon-hat": "Mũ Cao Bồi",
  bible: "Kinh Thánh",
  canteen: "Bình Nước",
  "pony-express": "Thư Tốc Hành",
  conestoga: "Xe Mui Bạt",
  "can-can": "Phá Trang Bị",
  knife: "Dao Găm",
  hideout: "Nơi Ẩn Nấp",
  binocular: "Ống Nhòm",
  dodge: "Né Đòn",
  punch: "Đấm Thẳng",
  "rag-time": "Trộm Bài",
  brawl: "Ẩu Đả",
  springfield: "Súng Trường Xa",
  whisky: "Rượu Mạnh",
  whiskey: "Rượu Mạnh",
  tequila: "Rượu Cay",
};

const CHECK_KIND_VI: StringMap = {
  barrel: "Thùng Gỗ",
  jail: "Nhà Tù",
  dynamite: "Thuốc Nổ",
  blackjack: "rút lá thứ hai",
  "black-jack": "rút lá thứ hai",
};

function normKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[!?.,'"’]+/g, "")
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-")
    .trim();
}

export function viCardName(idOrName?: string, fallbackName?: string): string {
  const first = (idOrName || "").trim();
  const second = (fallbackName || "").trim();
  if (!first && !second) return "";

  const raw = second || first;
  const parts = raw.match(/^([^(]+?)(\s*\([^)]+\))?$/);
  const baseText = parts ? parts[1].trim() : raw;
  const suffix = parts && parts[2] ? parts[2] : "";

  if (first) {
    const byFirst = CARD_VI[normKey(first)];
    if (byFirst) return `${byFirst}${suffix}`;
  }
  const byBase = CARD_VI[normKey(baseText)];
  if (byBase) return `${byBase}${suffix}`;
  return raw;
}

export function viCheckKind(kind?: string): string {
  if (!kind) return "";
  return CHECK_KIND_VI[normKey(kind)] ?? kind;
}
