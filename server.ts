// Custom Next.js server that also hosts the Socket.IO game transport: it wires
// every client event (create/join/rejoin, draft, card play, reactions, turn
// flow, restart) to the in-memory game engine and broadcasts filtered views.
import { createServer } from "http";
import next from "next";
import { Server } from "socket.io";
import { ClientToServerEvents, ServerToClientEvents, RtcPeer, Look } from "./lib/types";
import * as game from "./lib/game";
import * as bot from "./lib/bot";

// How long between successive bot actions, so a human can follow along.
const BOT_TICK_MS = 850;
// The socket.io room every home-page listener sits in, so the room browser can be
// pushed to exactly the people looking at it and nobody else.
const HOME = "home";
// How long a "somebody is taking your card" dialog waits before waving itself through.
// Long enough to read a one-line sentence twice; short enough that an absent player is
// an eight-second pause rather than a dead table.
const ACK_MS = 8000;

// Thời gian chờ trước khi chuyển quyền chủ phòng nếu host mất kết nối (đủ để F5 kịp quay lại).
const HOST_TRANSFER_MS = 30_000;

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => handle(req, res));

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: "*" },
    pingInterval: 10000,
    pingTimeout: 8000,
  });

  // Which body each player picked for their figure, by room and player id.
  //
  // Beside the engine rather than inside it: this is a costume, and the rules must not
  // be able to see it. It is also the only per-player state the server owns, so it is
  // the one thing here that has to answer for its own lifetime — see the sweep in
  // `disconnect`, which is where reaped rooms get collected.
  const looks = new Map<string, Map<string, Look>>();

  function remember(code: string, playerId: string, look?: Look) {
    if (!look) return;
    let m = looks.get(code);
    if (!m) looks.set(code, (m = new Map()));
    m.set(playerId, look);
  }

  // Push the room browser to whoever is on the home page.
  //
  // Both guards exist because this hangs off broadcast(), which runs after every
  // card played: without them a table mid-game would re-send an identical room
  // list on every action, to an audience that is usually nobody.
  let lastList = "";
  function emitLobbies() {
    if (!io.sockets.adapter.rooms.get(HOME)?.size) return;
    const lobbies = game.listLobbies();
    const json = JSON.stringify(lobbies);
    if (json === lastList) return;
    lastList = json;
    io.to(HOME).emit("roomList", lobbies);
  }

  // Send every connected player their OWN personalized (hidden-info-filtered) view.
  function broadcast(code: string) {
    const room = game.getRoom(code);
    if (!room) return;
    game.refillEmptyHands(room); // Suzy Lafayette
    const chosen = looks.get(code);
    // No draft/reaction countdowns: players take as long as they need. Only bots are
    // auto-paced (below), and the one acknowledgement that carries no decision (see
    // scheduleAck); every real human choice waits indefinitely.
    for (const p of room.players) {
      if (p.socketId && p.connected) {
        const view = game.viewFor(room, p.id);
        // Painted on afterwards, so viewFor never learns the field exists.
        if (chosen) for (const q of view.players) q.look = chosen.get(q.id);
        io.to(p.socketId).emit("view", view);
      }
    }
    scheduleBots(room, code);
    scheduleAck(room, code);
    emitLobbies();
  }

  // "Somebody is taking your card" waves itself through if nobody answers.
  //
  // The ONLY pending with a timer, and only because it is the only one with nothing to
  // decide: the victim cannot refuse, so the dialog exists to be read, and a read has a
  // natural length. Every other pending is a real choice and blocks forever by design.
  // Without this, the most common interruption in the game — a Panic! — would hand any
  // player who walked away the power to freeze the table.
  //
  // Cleared and restarted on every broadcast rather than tracked: while this pending is
  // open nothing else can act, so there is at most one spare broadcast to restart it.
  function scheduleAck(room: game.Room, code: string) {
    if (room.ackTimer) {
      clearTimeout(room.ackTimer);
      room.ackTimer = null;
    }
    const p = room.pending;
    if (p?.kind !== "taken") return;
    const victimId = p.victimId;
    room.ackTimer = setTimeout(() => {
      room.ackTimer = null;
      // Re-check: they may have acknowledged it in the meantime, and a different
      // pending may have opened since.
      const now = game.getRoom(code)?.pending;
      if (now?.kind !== "taken" || now.victimId !== victimId) return;
      if (game.respond(code, victimId, "pass").ok) broadcast(code);
    }, ACK_MS);
  }

  // If a bot is due to act, run one action after a short delay, then broadcast
  // again (which re-checks for the next bot action). One timer per room.
  function scheduleBots(room: game.Room, code: string) {
    if (room.botTimer || !bot.hasBotToAct(code)) return;
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (bot.step(code)) broadcast(code);
    }, BOT_TICK_MS);
  }

  const hostTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function clearHostTimer(code: string) {
    const t = hostTimers.get(code);
    if (t) {
      clearTimeout(t);
      hostTimers.delete(code);
    }
  }

  function scheduleHostTransfer(code: string) {
    clearHostTimer(code);
    const room = game.getRoom(code);
    if (!room) return;
    const host = room.players.find((p) => p.id === room.hostId);
    if (host && host.socketId && host.connected) return;
    if (!room.players.some((p) => !p.isBot && p.id !== room.hostId && p.socketId && p.connected)) return;

    hostTimers.set(
      code,
      setTimeout(() => {
        hostTimers.delete(code);
        const now = game.getRoom(code);
        if (!now) return;
        const currentHost = now.players.find((p) => p.id === now.hostId);
        if (currentHost && currentHost.socketId && currentHost.connected) return;
        const nextHost = now.players.find(
          (p) => !p.isBot && p.id !== now.hostId && p.socketId && p.connected,
        );
        if (!nextHost) return;
        now.players.forEach((p) => (p.isHost = p.id === nextHost.id));
        now.hostId = nextHost.id;
        broadcast(code);
      }, HOST_TRANSFER_MS),
    );
  }

  // Room codes travel as user input (typed, pasted, from a URL), so every handler
  // normalises before touching the room map.
  function normCode(code: string | undefined): string {
    return (code || "").toUpperCase().trim();
  }

  function playerIdOf(code: string, socketId: string): string | null {
    const room = game.getRoom(code);
    if (!room) return null;
    return room.players.find((p) => p.socketId === socketId)?.id ?? null;
  }

  // True only if this socket is the room's host. Guards lifecycle actions
  // (start/restart/playAgain/addBot/removeBot) so any client that merely knows
  // the room code can't reset or start someone else's game.
  function isHost(code: string, socketId: string): boolean {
    const room = game.getRoom(code);
    return !!room && playerIdOf(code, socketId) === room.hostId;
  }

  // Host, or any seated human in a matchmade room (see game.mayStart).
  function canStart(code: string, socketId: string): boolean {
    const room = game.getRoom(code);
    const pid = playerIdOf(code, socketId);
    const player = room?.players.find((p) => p.id === pid);
    return !!room && !!player && game.mayStart(room, player);
  }

  // --- WebRTC voice/video signaling ---------------------------------------
  // Media is peer-to-peer (mesh); the server only relays offer/answer/ICE and
  // tracks who currently has their camera/mic on, per room. `code -> set of
  // media-enabled socket ids`.
  const mediaRooms = new Map<string, Set<string>>();

  // ICE servers handed to browsers at call-join time. Read from env at RUNTIME
  // (not baked into the client bundle) so TURN credentials can rotate without a
  // rebuild. STUN is enough on open networks; TURN is the relay fallback for
  // peers behind strict NAT/firewalls. Set TURN_URL/TURN_USERNAME/TURN_CREDENTIAL
  // (and optionally STUN_URL) in the app's environment.
  function iceServers(): RTCIceServer[] {
    const list: RTCIceServer[] = [{ urls: process.env.STUN_URL || "stun:stun.l.google.com:19302" }];
    if (process.env.TURN_URL) {
      list.push({
        urls: process.env.TURN_URL.split(",").map((u) => u.trim()),
        username: process.env.TURN_USERNAME,
        credential: process.env.TURN_CREDENTIAL,
      });
    }
    return list;
  }

  // Falls back to "Player": a peer can still be in the call after its seat is gone.
  function nameOf(code: string, socketId: string): string {
    const room = game.getRoom(code);
    return room?.players.find((p) => p.socketId === socketId)?.name || "Player";
  }
