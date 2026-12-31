"use client";

import { Character } from "@/lib/types";
import { CHARACTER_PHOTO } from "@/lib/characterArt";
import { CardTextFace } from "@/components/CardTextFace";
import { L, useLocale, charAbility } from "@/lib/i18n";

export function CharacterFace({ c }: { c: Character }) {
  const locale = useLocale();
  const portrait = CHARACTER_PHOTO[c.id];
  return (
    <div className="pcard pcard-md pc-character pc-char-card">
      <div className="pc-frame">
        <div className="pc-name pc-char-name">{c.name}</div>
        <div className="pc-center pc-char-center">
          {portrait ? (
            // eslint-disable-next-line @next/next/no-img-element -- local portrait sized by CSS inside a card
            <img className="pc-art pc-art-full" src={portrait} alt="" draggable={false} />
          ) : (
            <CardTextFace name={c.name} size="lg" />
          )}
          <span className="pc-lives" title={`${c.maxHp} ${L(locale, "máu", "life")}`}>
            {Array.from({ length: c.maxHp }, (_, i) => (
              <span key={i} className="pc-life">❤</span>
            ))}
          </span>
        </div>
        <div className="pc-desc pc-char-desc">
          {charAbility(locale, c.id)}
        </div>
      </div>
    </div>
  );
}
