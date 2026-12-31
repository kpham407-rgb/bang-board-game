"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { L, useLocale } from "@/lib/i18n";

type Pos = { x: number; y: number };

const STORAGE_KEY = "bang-log-panel-prefs-v1";

function savePrefs(collapsed: boolean, pos: Pos | null) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ collapsed, pos }));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

export function FloatingLog({
  children,
  logCount,
  inboxCount,
}: {
  children: ReactNode;
  logCount: number;
  inboxCount: number;
}) {
  const locale = useLocale();
  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const [collapsed, setCollapsed] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const [dragging, setDragging] = useState(false);
  const [seenLog, setSeenLog] = useState(logCount);
  const [seenInbox, setSeenInbox] = useState(inboxCount);

  const clampPos = (x: number, y: number, isCollapsed = collapsed): Pos => {
    if (typeof window === "undefined") return { x, y };
    const el = wrapRef.current;
    const w = el?.offsetWidth || (isCollapsed ? 150 : 268);
    const h = el?.offsetHeight || (isCollapsed ? 38 : 260);
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.min(Math.max(8, x), maxX),
      y: Math.min(Math.max(8, y), maxY),
    };
  };

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { collapsed?: boolean; pos?: Pos | null };
        if (typeof parsed.collapsed === "boolean") setCollapsed(parsed.collapsed);
        if (parsed.pos && typeof parsed.pos.x === "number" && typeof parsed.pos.y === "number") {
          setPos(parsed.pos);
        }
      } else if (window.innerWidth <= 960) {
        setCollapsed(true);
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage
    }
    setSeenLog(logCount);
    setSeenInbox(inboxCount);
    // Chỉ nạp cấu hình 1 lần khi mở bàn
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!collapsed) {
      setSeenLog(logCount);
      setSeenInbox(inboxCount);
    }
  }, [collapsed, logCount, inboxCount]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setPos((cur) => {
        if (!cur) return cur;
        const next = clampPos(cur.x, cur.y, collapsed);
        return next.x === cur.x && next.y === cur.y ? cur : next;
      });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsed]);

  useEffect(() => {
    const onResize = () => {
      setPos((cur) => {
        if (!cur) return cur;
        const next = clampPos(cur.x, cur.y);
        return next.x === cur.x && next.y === cur.y ? cur : next;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  const toggleCollapsed = (next: boolean) => {
    setCollapsed(next);
    if (!next) {
      setSeenLog(logCount);
      setSeenInbox(inboxCount);
    }
    savePrefs(next, pos);
  };

  const resetPos = () => {
    setPos(null);
    savePrefs(collapsed, null);
  };

  const startDrag = (e: PointerEvent<HTMLElement>, allowClickToggle: boolean) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!allowClickToggle && (e.target as HTMLElement).closest("button")) return;
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onDragMove = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 5) {
      d.moved = true;
    }
    if (d.moved) {
      setPos(clampPos(d.originX + dx, d.originY + dy));
    }
  };

  const endDrag = (e: PointerEvent<HTMLElement>, toggleOnClick: boolean) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (d.moved) {
      const next = clampPos(d.originX + (e.clientX - d.startX), d.originY + (e.clientY - d.startY));
      setPos(next);
      savePrefs(collapsed, next);
    } else if (toggleOnClick) {
      toggleCollapsed(false);
    }
  };

  const unread = collapsed ? Math.max(0, logCount - seenLog) : 0;
  const hasNewInbox = collapsed && inboxCount > seenInbox;
  const posStyle = pos ? { left: pos.x, top: pos.y, right: "auto" } : { top: 54, right: 10 };

  return (
    <div
      ref={wrapRef}
      style={posStyle}
      className={`tqs-log-window${collapsed ? " collapsed" : ""}${dragging ? " dragging" : ""}`}
    >
      {collapsed ? (
        <div
          role="button"
          tabIndex={0}
          className="tqs-log-pill"
          title={L(locale, "Bấm để mở · giữ để kéo", "Click to expand · drag to move")}
          onPointerDown={(e) => startDrag(e, true)}
          onPointerMove={onDragMove}
          onPointerUp={(e) => endDrag(e, true)}
          onPointerCancel={(e) => endDrag(e, false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleCollapsed(false);
            }
          }}
        >
          <span className="tqs-log-grip" aria-hidden="true">⋮⋮</span>
          <span>📜 {L(locale, "Lịch sử", "Log")}</span>
          {unread > 0 && <span className="tqs-log-badge">+{unread}</span>}
          {hasNewInbox && <span className="tqs-log-dot" aria-label="Thông báo mới" />}
        </div>
      ) : (
        <>
          <div
            className="tqs-log-handle"
            title={L(locale, "Kéo để di chuyển · nhấn đúp về góc phải", "Drag to move · double-click to reset")}
            onPointerDown={(e) => startDrag(e, false)}
            onPointerMove={onDragMove}
            onPointerUp={(e) => endDrag(e, false)}
            onPointerCancel={(e) => endDrag(e, false)}
            onDoubleClick={resetPos}
          >
            <span className="tqs-log-grip" aria-hidden="true">⋮⋮</span>
            <span className="tqs-log-title">📜 {L(locale, "Lịch sử", "Log")}</span>
            <div className="tqs-log-actions">
              {pos && (
                <button
                  type="button"
                  className="tqs-log-btn"
                  title={L(locale, "Đưa về góc phải trên", "Reset position")}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={resetPos}
                >
                  ↺
                </button>
              )}
              <button
                type="button"
                className="tqs-log-btn"
                title={L(locale, "Thu nhỏ lịch sử", "Minimize log")}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => toggleCollapsed(true)}
              >
                −
              </button>
            </div>
          </div>
          <div className="tqs-log-body">{children}</div>
        </>
      )}
    </div>
  );
}
