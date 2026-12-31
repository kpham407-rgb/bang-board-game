// Mặt bài toàn chữ, cho những lá chưa có tranh.
//
// 22 trong 44 loại lá không có ảnh lẫn vector — đúng bằng phần Dodge City.
// Tên lá cũng đang nằm ở .pc-name phía trên, nên khi mặt chữ này bật thì phần đó tắt.

// Chiều rộng/cao còn lại của ô art sau khi trừ padding, đọc từ globals.css:
//   md: thẻ 104×150, padding 7 + viền trong 3 → rộng 84
//   sm: thẻ 72×104,  padding 5 + viền trong 2 → rộng 58
//   lg: thẻ nhân vật 168×226, ô art cao 132 (đặt cứng trong CharacterFace)
const BOX = { md: { w: 84, h: 62 }, sm: { w: 58, h: 44 }, lg: { w: 140, h: 118 } } as const;

// Bề rộng trung bình một ký tự chữ hoa serif đậm (nới nhẹ cho chữ tiếng Việt rộng như Ư, Ơ, Đ, M).
const ADVANCE = 0.66;
// Giãn dòng đủ chỗ cho dấu chồng tiếng Việt in hoa (Ắ, Ấ, Ẩ, Ổ, Ộ, ƯỢ...).
const LINE_HEIGHT = 1.22;
const CAP = { md: 21, sm: 15, lg: 34 } as const;

export function CardTextFace({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const words = name
    .normalize("NFC")
    .toLocaleUpperCase("vi-VN")
    .split(/\s+/)
    .filter(Boolean);
  const box = BOX[size];
  const longest = Math.max(...words.map((w) => w.length), 1);

  // Vừa bề ngang theo từ dài nhất, VÀ vừa bề dọc theo số dòng.
  const byWidth = box.w / (longest * ADVANCE);
  const byHeight = box.h / (words.length * LINE_HEIGHT);
  const px = Math.min(CAP[size], byWidth, byHeight);

  return (
    <span
      className="pc-textface"
      style={{ fontSize: `${px.toFixed(1)}px`, lineHeight: LINE_HEIGHT }}
    >
      {words.map((w, i) => (
        <span key={i}>{w}</span>
      ))}
    </span>
  );
}
