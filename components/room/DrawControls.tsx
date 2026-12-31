"use client";

import { PlayerView } from "@/lib/types";
import { L, useLocale } from "@/lib/i18n";

// Keep a direct draw button on top so touch users (especially phone landscape, where
// the deck pile is compact) can draw in one tap. Pedro Ramirez keeps his discard-pile
// button right underneath.
export function DrawControls({
  you,
  onDraw,
}: {
  you: PlayerView["you"];
  onDraw: (source?: "deck" | "discard" | "player" | "equipment", targetId?: string, cardId?: string) => void;
}) {
  const locale = useLocale();
  const mode = you.character?.effect.drawMode ?? "";
  return (
    <>
      <button
        type="button"
        className="tqs-quick-draw-btn"
        onClick={() => onDraw()}
      >
        {mode === "jesse" || mode === "pedro" || mode === "brennan"
          ? L(locale, "🂠 Rút bài thường", "🂠 Draw normally")
          : L(locale, "🂠 Rút bài", "🂠 Draw")}
      </button>
      {mode === "pedro" && (
        <button type="button" className="ghost" onClick={() => onDraw("discard")}>
          {L(locale, "Rút lá bỏ trên cùng + 1", "Take top discard + 1")}
        </button>
      )}
      <div className="tqs-draw-hint">
        {mode === "jesse" || mode === "pedro"
          ? L(
              locale,
              "Hoặc bấm bộ bài giữa bàn để rút thường",
              "Or click the deck in the middle to draw normally"
            )
          : L(
              locale,
              "Hoặc bấm trực tiếp vào bộ bài giữa bàn",
              "Or click the deck in the middle directly"
            )}
        {mode === "jesse" && (
          <div style={{ marginTop: 4, fontWeight: 500, opacity: 0.9 }}>
            {L(
              locale,
              "…hoặc bấm vào chỗ bài của người đang sáng viền để rút 1 lá từ tay họ",
              "…or click a highlighted player's cards to draw 1 from their hand"
            )}
          </div>
        )}
      </div>
    </>
  );
}
