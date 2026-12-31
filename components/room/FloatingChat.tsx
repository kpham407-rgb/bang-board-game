"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from "react";
import { getSocket } from "@/lib/socketClient";
import { L, useLocale } from "@/lib/i18n";

type Pos = { x: number; y: number };

type ChatMessage = {
  id: string;
  playerId: string;
  name: string;
  text: string;
  ts: number;
};

type ChatList = ChatMessage[];
type IdSet = Set<string>;

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
};

type ChatSocket = {
  connected: boolean;
  emit(event: "chatHistory", payload: { code: string }): void;
  emit(event: "chatSend", payload: { code: string; text: string }): void;
  on(event: "chatHistory", fn: (msgs: ChatList) => void): void;
  on(event: "chatMsg", fn: (msg: ChatMessage) => void): void;
  off(event: "chatHistory", fn: (msgs: ChatList) => void): void;
  off(event: "chatMsg", fn: (msg: ChatMessage) => void): void;
};

const STORAGE_KEY = "bang-chat-panel-prefs-v1";
const MOBILE_MQ =
  "(max-width: 767px) and (orientation: portrait), (max-height: 520px) and (orientation: landscape)";
const QUICK_ITEMS = ["👍", "😂", "🎯", "🔥", "GG"];
const MAX_LOCAL_MSGS = 120;

function isMobileViewport(): boolean {
  return typeof window !== "undefined" && window.matchMedia(MOBILE_MQ).matches;
}

function savePrefs(collapsed: boolean, pos: Pos | null) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ collapsed, pos }));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

function clampPos(
  x: number,
  y: number,
  el: HTMLDivElement | null,
  isCollapsed: boolean,
): Pos {
  if (typeof window === "undefined") return { x, y };
  const w = el?.offsetWidth || (isCollapsed ? 116 : 284);
  const h = el?.offsetHeight || (isCollapsed ? 38 : 310);
  const maxX = Math.max(8, window.innerWidth - w - 8);
  const maxY = Math.max(8, window.innerHeight - h - 8);
  return {
    x: Math.min(Math.max(8, x), maxX),
    y: Math.min(Math.max(8, y), maxY),
  };
}

function mergeMessages(prev: ChatList, incoming: ChatList): ChatList {
  const seen = new Set(prev.map((m) => m.id));
  const next = prev.slice();
  for (const m of incoming) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      next.push(m);
    }
  }
  next.sort((a, b) => a.ts - b.ts);
  return next.length > MAX_LOCAL_MSGS ? next.slice(next.length - MAX_LOCAL_MSGS) : next;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export default function FloatingChat({
  code,
  selfPlayerId,
  rejoinSeq,
}: {
  code: string;
  selfPlayerId: string;
  rejoinSeq: number;
}) {
  const locale = useLocale();
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const seenIdsRef = useRef<IdSet>(new Set());
  const shouldStickRef = useRef(true);
  const collapsedRef = useRef(true);
  const selfPlayerIdRef = useRef(selfPlayerId);

  const [collapsed, setCollapsed] = useState(true);
  const [pos, setPos] = useState<Pos | null>(null);
  const [dragging, setDragging] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [messages, setMessages] = useState<ChatList>([]);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState("");
  const [errNote, setErrNote] = useState<string | null>(null);

  collapsedRef.current = collapsed;
  selfPlayerIdRef.current = selfPlayerId;

  useEffect(() => {
    const mobile = isMobileViewport();
    setIsMobile(mobile);
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { collapsed?: boolean; pos?: Pos | null };
        if (mobile) {
          setCollapsed(true);
        } else if (typeof parsed.collapsed === "boolean") {
          setCollapsed(parsed.collapsed);
        }
        if (
          parsed.pos &&
          typeof parsed.pos.x === "number" &&
          typeof parsed.pos.y === "number"
        ) {
          setPos(parsed.pos);
        }
      } else if (mobile) {
        setCollapsed(true);
      }
    } catch {
      if (mobile) setCollapsed(true);
    }
  }, []);

  useEffect(() => {
    if (isMobile) return;
    const id = requestAnimationFrame(() => {
      setPos((cur) => {
        if (!cur) return cur;
        const next = clampPos(cur.x, cur.y, wrapRef.current, collapsed);
        return next.x === cur.x && next.y === cur.y ? cur : next;
      });
    });
    return () => cancelAnimationFrame(id);
  }, [collapsed, isMobile]);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    const onMq = () => {
      const mobile = mq.matches;
      setIsMobile(mobile);
      if (mobile) {
        setDragging(false);
        dragRef.current = null;
        setCollapsed(true);
      }
    };
    const onResize = () => {
      if (mq.matches) return;
      setPos((cur) => {
        if (!cur) return cur;
        const next = clampPos(cur.x, cur.y, wrapRef.current, collapsedRef.current);
        return next.x === cur.x && next.y === cur.y ? cur : next;
      });
    };
    mq.addEventListener("change", onMq);
    window.addEventListener("resize", onResize);
    return () => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    const socket = getSocket() as unknown as ChatSocket;
    seenIdsRef.current.clear();
    setMessages([]);
    setUnread(0);
    setErrNote(null);

    const onHistory = (msgs: ChatList) => {
      if (!Array.isArray(msgs)) return;
      for (const m of msgs) {
        if (m && m.id) seenIdsRef.current.add(m.id);
      }
      setMessages((cur) => mergeMessages(cur, msgs));
    };

    const onMsg = (msg: ChatMessage) => {
      if (!msg || !msg.id || seenIdsRef.current.has(msg.id)) return;
      seenIdsRef.current.add(msg.id);
      setMessages((cur) => mergeMessages(cur, [msg]));
      if (msg.playerId === selfPlayerIdRef.current) {
        shouldStickRef.current = true;
      } else if (collapsedRef.current) {
        setUnread((u) => u + 1);
      }
    };

    socket.on("chatHistory", onHistory);
    socket.on("chatMsg", onMsg);
    if (socket.connected) {
      socket.emit("chatHistory", { code });
    }

    return () => {
      socket.off("chatHistory", onHistory);
      socket.off("chatMsg", onMsg);
    };
  }, [code]);

  useEffect(() => {
    if (rejoinSeq === 0) return;
    const socket = getSocket() as unknown as ChatSocket;
    if (socket.connected) {
      socket.emit("chatHistory", { code });
    }
  }, [code, rejoinSeq]);

  useEffect(() => {
    if (collapsed) return;
    const el = listRef.current;
    if (el && shouldStickRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, collapsed]);

  const toggleCollapsed = (next: boolean) => {
    setCollapsed(next);
    if (!next) {
      setUnread(0);
      shouldStickRef.current = true;
    }
    if (!isMobileViewport()) {
      savePrefs(next, pos);
    }
  };

  const resetPos = () => {
    if (isMobileViewport()) return;
    setPos(null);
    savePrefs(collapsed, null);
  };

  const startDrag = (e: PointerEvent<HTMLElement>, allowClickToggle: boolean) => {
    if (isMobileViewport()) return;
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
      setPos(clampPos(d.originX + dx, d.originY + dy, wrapRef.current, collapsed));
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
      const next = clampPos(
        d.originX + (e.clientX - d.startX),
        d.originY + (e.clientY - d.startY),
        wrapRef.current,
        collapsed,
      );
      setPos(next);
      savePrefs(collapsed, next);
    } else if (toggleOnClick) {
      toggleCollapsed(false);
    }
  };

  const sendText = (raw: string): boolean => {
    const clean = raw.trim();
    if (!clean) return false;
    const socket = getSocket() as unknown as ChatSocket;
    if (!socket.connected) {
      setErrNote(L(locale, "Mất kết nối — chưa gửi được", "Disconnected — not sent"));
      return false;
    }
    setErrNote(null);
    socket.emit("chatSend", { code, text: clean.slice(0, 300) });
    return true;
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sendText(draft)) {
      setDraft("");
    }
  };

  const onListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    shouldStickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

  const posStyle = isMobile
    ? undefined
    : pos
    ? { left: pos.x, top: pos.y, right: "auto" }
    : undefined;

  return (
    <div
      ref={wrapRef}
      style={posStyle}
      className={`tqs-chat-window${collapsed ? " collapsed" : ""}${dragging ? " dragging" : ""}${isMobile ? " mobile" : ""}`}
    >
      {collapsed ? (
        <div
          role="button"
          tabIndex={0}
          className="tqs-chat-pill"
          title={
            isMobile
              ? L(locale, "Mở chat", "Open chat")
              : L(locale, "Bấm để mở chat · giữ để kéo", "Click to open chat · drag to move")
          }
          onClick={() => {
            if (isMobile) toggleCollapsed(false);
          }}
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
          <span className="tqs-chat-grip" aria-hidden="true">⋮⋮</span>
          <span>💬 {L(locale, "Chat", "Chat")}</span>
          {unread > 0 && <span className="tqs-chat-badge">+{unread}</span>}
        </div>
      ) : (
        <>
          <div
            className="tqs-chat-handle"
            title={
              isMobile
                ? L(locale, "Chat phòng", "Room chat")
                : L(locale, "Kéo để di chuyển · nhấn đúp về chỗ cũ", "Drag to move · double-click to reset")
            }
            onPointerDown={(e) => startDrag(e, false)}
            onPointerMove={onDragMove}
            onPointerUp={(e) => endDrag(e, false)}
            onPointerCancel={(e) => endDrag(e, false)}
            onDoubleClick={() => {
              if (!isMobile) resetPos();
            }}
          >
            <span className="tqs-chat-grip" aria-hidden="true">⋮⋮</span>
            <span className="tqs-chat-title">💬 {L(locale, "Chat phòng", "Room chat")}</span>
            <div className="tqs-chat-actions">
              {pos && !isMobile && (
                <button
                  type="button"
                  className="tqs-chat-btn"
                  title={L(locale, "Đưa về vị trí mặc định", "Reset position")}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={resetPos}
                >
                  ↺
                </button>
              )}
              <button
                type="button"
                className="tqs-chat-btn"
                title={L(locale, "Thu nhỏ khung chat", "Minimize chat")}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => toggleCollapsed(true)}
              >
                −
              </button>
            </div>
          </div>

          <div ref={listRef} className="tqs-chat-list" onScroll={onListScroll}>
            {messages.length === 0 ? (
              <div className="tqs-chat-empty">
                {L(locale, "Chưa có tin nhắn. Gửi câu gì đó nhé!", "No messages yet. Say hi!")}
              </div>
            ) : (
              messages.map((m) => {
                const mine = m.playerId === selfPlayerId;
                return (
                  <div key={m.id} className={`tqs-chat-msg${mine ? " mine" : ""}`}>
                    <div className="tqs-chat-meta">
                      <strong>{mine ? L(locale, "Bạn", "You") : m.name}</strong>
                      <span>{formatTime(m.ts)}</span>
                    </div>
                    <div className="tqs-chat-text">{m.text}</div>
                  </div>
                );
              })
            )}
          </div>

          <div className="tqs-chat-quick-row">
            {QUICK_ITEMS.map((item) => (
              <button
                key={item}
                type="button"
                className="tqs-chat-quick"
                onClick={() => sendText(item)}
              >
                {item}
              </button>
            ))}
          </div>

          {errNote && <div className="tqs-chat-err">{errNote}</div>}

          <form className="tqs-chat-form" onSubmit={onSubmit}>
            <input
              ref={inputRef}
              type="text"
              className="tqs-chat-input"
              maxLength={300}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  inputRef.current?.blur();
                }
              }}
              placeholder={L(locale, "Nhập tin nhắn…", "Type a message…")}
            />
            <button type="submit" className="tqs-chat-send" disabled={!draft.trim()}>
              {L(locale, "Gửi", "Send")}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
