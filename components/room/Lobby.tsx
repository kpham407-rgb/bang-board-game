"use client";

// Phòng chờ: cái bàn đang đầy dần, ba luật bàn, và nút bắt đầu.
import { useEffect, useState } from "react";
import Link from "next/link";
import { PlayerView, ROLE_EMOJI, type EventLevel, type Role, MAX_PLAYERS, MIN_PLAYERS } from "@/lib/types";
import { L, useLocale, roleLabel, eventLevelLabel, missionsOnLabel, dodgeCityOnLabel } from "@/lib/i18n";
import { SeatGrid } from "./lobby/SeatGrid";
import { RuleRow } from "./lobby/RuleRow";

type RoleCounts = Record<Role, number>;

const ROLE_ORDER: Role[] = ["sheriff", "deputy", "outlaw", "renegade"];

export function Lobby({
  view,
  onStart,
  onAddBot,
  onRemoveBot,
  onSetEventLevel,
  onSetMissionsOn,
  onSetDodgeCityOn,
  onSetRoleCounts,
}: {
  view: PlayerView;
  onStart: () => void;
  onAddBot: () => void;
  onRemoveBot: () => void;
  onSetEventLevel: (level: EventLevel) => void;
  onSetMissionsOn: (on: boolean) => void;
  onSetDodgeCityOn: (on: boolean) => void;
  onSetRoleCounts: (counts: RoleCounts | null) => void;
}) {
  const locale = useLocale();
  const n = view.players.length;
  const canStart = view.you.canStart && n >= MIN_PLAYERS && n <= MAX_PLAYERS;
  const host = view.you.isHost;

  const { sheriff, deputy, outlaw, renegade } = view.roleCounts;
  const [draft, setDraft] = useState<RoleCounts>({ sheriff, deputy, outlaw, renegade });

  useEffect(() => {
    setDraft({ sheriff, deputy, outlaw, renegade });
  }, [n, sheriff, deputy, outlaw, renegade]);

  const total = draft.sheriff + draft.deputy + draft.outlaw + draft.renegade;
  const dirty =
    draft.sheriff !== sheriff ||
    draft.deputy !== deputy ||
    draft.outlaw !== outlaw ||
    draft.renegade !== renegade;
  const hasOpponent = draft.outlaw + draft.renegade >= 1;
  const diff = n - total;

  const adjustRole = (role: Role, delta: number) => {
    if (role === "sheriff") return;
    const nextVal = draft[role] + delta;
    if (nextVal < 0) return;
    if (nextVal > n - 1) return;
    const next: RoleCounts = { ...draft, [role]: nextVal };
    setDraft(next);
    const nextTotal = next.sheriff + next.deputy + next.outlaw + next.renegade;
    if (nextTotal === n && next.sheriff === 1 && next.outlaw + next.renegade >= 1) {
      onSetRoleCounts(next);
    }
  };

  const cancelDraft = () => {
    setDraft({ sheriff, deputy, outlaw, renegade });
  };

  const resetRoles = () => {
    setDraft({ sheriff, deputy, outlaw, renegade });
    if (view.customRoleSetup) {
      onSetRoleCounts(null);
    }
  };

  return (
    <div className="card wide lobby-card">
      <h2 className="section-title">{L(locale, "Bàn chờ", "The table")}</h2>
      <p className="muted">
        {n < MIN_PLAYERS
          ? L(locale, `${n}/${MAX_PLAYERS} người · cần tối thiểu ${MIN_PLAYERS} để bắt đầu`, `${n}/${MAX_PLAYERS} players · need at least ${MIN_PLAYERS} to start`)
          : L(locale, `${n}/${MAX_PLAYERS} người · đủ để bắt đầu`, `${n}/${MAX_PLAYERS} players · ready to start`)}
      </p>

      <SeatGrid players={view.players} youId={view.you.id} isHost={host} onAddBot={onAddBot} onRemoveBot={onRemoveBot} />

      {view.roleSetup.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
              marginBottom: 6,
            }}
          >
            <label style={{ margin: 0 }}>
              {L(locale, `Phân bố vai với ${n} người`, `Roles for ${n} players`)}
              {view.customRoleSetup && (
                <span style={{ opacity: 0.8, fontWeight: 400 }}>
                  {L(locale, " · Tùy chỉnh", " · Custom")}
                </span>
              )}
            </label>
            {host && (dirty || view.customRoleSetup) && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {dirty && (
                  <button
                    type="button"
                    className="rule-more"
                    style={{ width: "auto", margin: 0 }}
                    onClick={cancelDraft}
                  >
                    {L(locale, "Hủy", "Cancel")}
                  </button>
                )}
                <button
                  type="button"
                  className="rule-more"
                  style={{ width: "auto", margin: 0 }}
                  onClick={resetRoles}
                >
                  {L(locale, "Mặc định", "Default")}
                </button>
              </div>
            )}
          </div>

          {host ? (
            <div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                  gap: 8,
                }}
              >
                {ROLE_ORDER.map((role) => {
                  const count = draft[role];
                  const locked = role === "sheriff";
                  return (
                    <div
                      key={role}
                      className="badge"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "6px 10px",
                      }}
                    >
                      <span>
                        {ROLE_EMOJI[role]} {roleLabel(locale, role)}
                      </span>
                      {locked ? (
                        <span style={{ opacity: 0.75, fontSize: "0.85em", whiteSpace: "nowrap" }}>
                          ×1 {L(locale, "(cố định)", "(fixed)")}
                        </span>
                      ) : (
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="ghost"
                            aria-label={`${roleLabel(locale, role)} -1`}
                            disabled={count <= 0}
                            onClick={() => adjustRole(role, -1)}
                            style={{
                              width: 28,
                              minWidth: 28,
                              height: 26,
                              padding: 0,
                              margin: 0,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              lineHeight: 1,
                            }}
                          >
                            −
                          </button>
                          <span style={{ minWidth: 18, textAlign: "center", fontWeight: 700 }}>
                            {count}
                          </span>
                          <button
                            type="button"
                            className="ghost"
                            aria-label={`${roleLabel(locale, role)} +1`}
                            disabled={count >= n - 1}
                            onClick={() => adjustRole(role, 1)}
                            style={{
                              width: 28,
                              minWidth: 28,
                              height: 26,
                              padding: 0,
                              margin: 0,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              lineHeight: 1,
                            }}
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {dirty && (
                <p className="muted" style={{ marginTop: 6, marginBottom: 0, fontSize: "0.88rem" }}>
                  {!hasOpponent
                    ? L(
                        locale,
                        "Chưa áp dụng: cần ít nhất 1 Tội Phạm hoặc Phản Bội.",
                        "Not applied: need at least 1 Outlaw or Renegade."
                      )
                    : diff > 0
                    ? L(
                        locale,
                        `Chưa áp dụng: đang ${total}/${n}, cần thêm ${diff} vai (đang dùng phân bố đã lưu).`,
                        `Not applied: ${total}/${n}, add ${diff} more (using saved setup).`
                      )
                    : L(
                        locale,
                        `Chưa áp dụng: đang ${total}/${n}, cần giảm ${-diff} vai (đang dùng phân bố đã lưu).`,
                        `Not applied: ${total}/${n}, remove ${-diff} (using saved setup).`
                      )}
                </p>
              )}
            </div>
          ) : (
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
              {view.roleSetup.map((r) => (
                <span key={r.role} className="badge">
                  {ROLE_EMOJI[r.role]} {roleLabel(locale, r.role)} ×{r.count}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <label style={{ marginTop: 16 }}>{L(locale, "Luật bàn", "Table rules")}</label>
      <div className="rule-block">
        <RuleRow
          label={L(locale, "Bộ mở rộng", "Expansion")}
          state={dodgeCityOnLabel(locale, view.dodgeCityOn)}
          on={view.dodgeCityOn}
          canEdit={host}
          onToggle={() => onSetDodgeCityOn(!view.dodgeCityOn)}
          description={L(
            locale,
            "Trộn thêm 40 lá của bộ mở rộng Dodge City vào nọc: dày hơn, nhiều Bang! và Beer hơn, thêm Riparo và Binocolo để giấu mình hoặc nhìn xa. Chỉ đổi được ở bàn chờ — nọc chia đúng một lần lúc bắt đầu ván.",
            "Shuffle Dodge City's 40 extra cards into the deck: a thicker pile, more Bang!s and Beers, plus Hideout and Binocular for hiding or seeing farther. Lobby only — the deck is dealt once, when the game starts."
          )}
        />
        <RuleRow
          label={L(locale, "Sự kiện ngẫu nhiên", "Random events")}
          state={eventLevelLabel(locale, view.eventLevel)}
          on={view.eventLevel === "on"}
          canEdit={host}
          onToggle={() => onSetEventLevel(view.eventLevel === "on" ? "off" : "on")}
          description={L(
            locale,
            "Đầu MỖI VÒNG — đúng lúc tới lượt Cảnh Sát Trưởng — bàn nhận 2–4 sự kiện cùng lúc, áp cho TẤT CẢ mọi người cho tới hết vòng: cấm bắn, bão cát, mưa bài, đảo chiều… Có hiệu lực ngay từ vòng đầu. Các sự kiện xung đột nhau không bao giờ ra cùng nhau, và không sự kiện nào lặp lại trong một ván.",
            "EVERY round — as play returns to the Sheriff — the table draws 2–4 events at once, all applying to EVERYONE until the round ends: no shooting, sandstorm, card rain, reversed order… Live from the very first round. Conflicting events are never drawn together, and no event repeats within a game."
          )}
        />
        <RuleRow
          label={L(locale, "Nhiệm vụ phụ", "Side missions")}
          state={missionsOnLabel(locale, view.missionsOn)}
          on={view.missionsOn}
          canEdit={host}
          onToggle={() => onSetMissionsOn(!view.missionsOn)}
          description={L(
            locale,
            "Mỗi người nhận MỘT nhiệm vụ bí mật, chỉ mình thấy. Mọi nhiệm vụ đều đòi hy sinh thật — chịu trúng đòn khi đang có Missed! trong tay, bỏ trọn một lượt, từ chối uống Beer khi đang thiếu máu… Làm xong thì được thưởng bài và cả bàn biết bạn đã làm gì.",
            "Everyone gets ONE secret mission, visible only to them. Every mission asks for a real sacrifice — taking a hit while holding a Missed!, spending a whole turn on nothing, refusing a Beer while wounded… Finish it and you draw cards, and the table learns what you did."
          )}
        />
      </div>

      <Link href="/luat" className="quiet-link">
        {L(locale, "Xem toàn bộ lá bài và nhân vật", "Browse every card and character")}
      </Link>

      <div style={{ height: 14 }} />
      {view.you.canStart ? (
        <button onClick={onStart} disabled={!canStart}>
          {n < MIN_PLAYERS ? L(locale, `Cần thêm ${MIN_PLAYERS - n} người`, `Need ${MIN_PLAYERS - n} more`) : L(locale, "Bắt đầu ván", "Start game")}
        </button>
      ) : (
        <p className="muted">{L(locale, "Đang chờ chủ bàn bắt đầu…", "Waiting for the host to start…")}</p>
      )}
    </div>
  );
}
