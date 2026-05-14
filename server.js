/**
 * LaughMeggle — Signaling Server (v2 final)
 * ----------------------------------------
 * - Matchmaking queue (casual + ranked)
 * - WebRTC SDP/ICE relay
 * - Real online player count broadcast
 * - Real queue count broadcast
 * - Friend rooms via invite code
 * - In-match chat relay
 * - Crack/result reporting
 * - Live leaderboard (in-memory)
 *
 * Run:
 *   npm install
 *   npm start
 */

const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

app.use(express.static(path.join(__dirname, "public")));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

/* ============== STATE ============== */
const waitingCasual = [];           // socket ids waiting (casual)
const waitingRanked = [];           // socket ids waiting (ranked)
const rooms = new Map();            // roomId -> { players: [a,b], mode, startedAt }
const playerRoom = new Map();       // socket id -> roomId
const playerMeta = new Map();       // socket id -> { username, rank, lp, wins, streak }
const friendRooms = new Map();      // code -> { hostId, guestId|null }

const LEADERBOARD_BASE = [
  { name: "xQuiet_void", av: "XQ", tier: "Laugh God", streak: 47, lp: 9840 },
  { name: "StoneMimi",   av: "SM", tier: "Immortal",  streak: 31, lp: 9201 },
  { name: "DryToast_99", av: "DR", tier: "Immortal",  streak: 22, lp: 8940 },
  { name: "KoldStare",   av: "KO", tier: "Elite",     streak: 18, lp: 8403 },
  { name: "ZenoTheBlank",av: "ZN", tier: "Elite",     streak: 14, lp: 8120 },
  { name: "PokerPriya",  av: "PK", tier: "Diamond",   streak: 12, lp: 7602 },
  { name: "ghost_ramen", av: "GR", tier: "Diamond",   streak:  9, lp: 7344 },
  { name: "saltedlemonn",av: "SL", tier: "Diamond",   streak:  7, lp: 7102 },
];

/* ============== HELPERS ============== */
const makeRoomId = () => "room_" + Math.random().toString(36).slice(2, 10);
const makeCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

function randomUsername() {
  const adj  = ["silent","stone","void","dry","cold","glass","mute","blank","grim","stoic","frozen","numb","still","pale","grave"];
  const noun = ["mimi","toast","stare","ghost","baron","priya","ramen","statue","monk","stone","ash","veil","crow","dusk","ember"];
  return adj[Math.random()*adj.length|0] + "_" + noun[Math.random()*noun.length|0] + (Math.random()*99|0);
}

function broadcastStats() {
  io.emit("stats", {
    online: io.sockets.sockets.size,
    queue: waitingCasual.length + waitingRanked.length,
    inMatch: rooms.size * 2,
  });
}

function leaveRoom(socket, notify = true) {
  const roomId = playerRoom.get(socket.id);
  if (!roomId) return;
  if (notify) socket.to(roomId).emit("peer-left");
  const room = rooms.get(roomId);
  if (room) {
    room.players.forEach(pid => playerRoom.delete(pid));
    rooms.delete(roomId);
  }
  socket.leave(roomId);
  playerRoom.delete(socket.id);
}

function removeFromQueues(id) {
  for (const q of [waitingCasual, waitingRanked]) {
    const i = q.indexOf(id);
    if (i !== -1) q.splice(i, 1);
  }
}

function tryMatch(queue, mode) {
  // Find two live, un-roomed players in the queue
  while (queue.length >= 2) {
    const a = queue.shift();
    if (!io.sockets.sockets.get(a) || playerRoom.has(a)) continue;
    // Find a partner that's still valid
    let bIdx = -1;
    for (let i = 0; i < queue.length; i++) {
      if (io.sockets.sockets.get(queue[i]) && !playerRoom.has(queue[i])) { bIdx = i; break; }
    }
    if (bIdx === -1) { queue.unshift(a); return; }
    const b = queue.splice(bIdx, 1)[0];

    const roomId = makeRoomId();
    rooms.set(roomId, { players: [a, b], mode, startedAt: Date.now() });
    playerRoom.set(a, roomId);
    playerRoom.set(b, roomId);

    const metaA = playerMeta.get(a) || { username: randomUsername(), rank: "Stranger" };
    const metaB = playerMeta.get(b) || { username: randomUsername(), rank: "Stranger" };

    io.sockets.sockets.get(a)?.join(roomId);
    io.sockets.sockets.get(b)?.join(roomId);

    io.to(a).emit("match-found", { roomId, initiator: true,  mode, opponent: metaB });
    io.to(b).emit("match-found", { roomId, initiator: false, mode, opponent: metaA });

    console.log(`[★] matched ${a} <-> ${b} in ${roomId} (${mode})`);
  }
}

/* ============== SOCKET ============== */
io.on("connection", (socket) => {
  console.log(`[+] ${socket.id} (online: ${io.sockets.sockets.size})`);

  // Default identity
  playerMeta.set(socket.id, {
    username: randomUsername(),
    rank: "◇ Gold II",
    lp: 1500 + (Math.random()*900|0),
    wins: 0,
    streak: 0,
  });

  socket.emit("registered", playerMeta.get(socket.id));
  socket.emit("leaderboard", LEADERBOARD_BASE);
  broadcastStats();

  socket.on("update-profile", (data = {}) => {
    const cur = playerMeta.get(socket.id) || {};
    playerMeta.set(socket.id, {
      ...cur,
      username: (data.username || cur.username).slice(0, 24),
      rank: data.rank || cur.rank,
    });
    socket.emit("registered", playerMeta.get(socket.id));
  });

  /* ---- MATCHMAKING ---- */
  socket.on("find-match", ({ mode = "casual" } = {}) => {
    if (playerRoom.has(socket.id)) return;
    removeFromQueues(socket.id);
    const q = mode === "ranked" ? waitingRanked : waitingCasual;
    q.push(socket.id);
    socket.emit("queue-status", { position: q.length, mode });
    tryMatch(q, mode);
    broadcastStats();
  });

  socket.on("cancel-match", () => {
    removeFromQueues(socket.id);
    broadcastStats();
  });

  /* ---- FRIEND ROOMS ---- */
  socket.on("create-friend-room", () => {
    const code = makeCode();
    friendRooms.set(code, { hostId: socket.id, guestId: null });
    socket.emit("friend-room-created", { code });
  });

  socket.on("join-friend-room", ({ code }) => {
    const fr = friendRooms.get((code || "").toUpperCase());
    if (!fr) return socket.emit("friend-room-error", { reason: "Invalid code" });
    if (fr.guestId) return socket.emit("friend-room-error", { reason: "Room full" });
    if (fr.hostId === socket.id) return socket.emit("friend-room-error", { reason: "Can't join your own room" });
    if (!io.sockets.sockets.get(fr.hostId)) {
      friendRooms.delete(code);
      return socket.emit("friend-room-error", { reason: "Host left" });
    }
    fr.guestId = socket.id;

    // Pair them just like matchmaking
    const roomId = makeRoomId();
    rooms.set(roomId, { players: [fr.hostId, socket.id], mode: "friend", startedAt: Date.now() });
    playerRoom.set(fr.hostId, roomId);
    playerRoom.set(socket.id, roomId);

    const metaA = playerMeta.get(fr.hostId);
    const metaB = playerMeta.get(socket.id);

    io.sockets.sockets.get(fr.hostId)?.join(roomId);
    socket.join(roomId);

    io.to(fr.hostId).emit("match-found", { roomId, initiator: true,  mode: "friend", opponent: metaB });
    io.to(socket.id).emit("match-found", { roomId, initiator: false, mode: "friend", opponent: metaA });

    friendRooms.delete((code || "").toUpperCase());
    broadcastStats();
  });

  /* ---- WEBRTC RELAY ---- */
  socket.on("webrtc-offer",  ({ roomId, offer })     => socket.to(roomId).emit("webrtc-offer",  { offer }));
  socket.on("webrtc-answer", ({ roomId, answer })    => socket.to(roomId).emit("webrtc-answer", { answer }));
  socket.on("webrtc-ice",    ({ roomId, candidate }) => socket.to(roomId).emit("webrtc-ice",    { candidate }));

  /* ---- IN-MATCH CHAT ---- */
  socket.on("chat-message", ({ roomId, text }) => {
    if (!text || typeof text !== "string") return;
    const meta = playerMeta.get(socket.id) || { username: "stranger" };
    socket.to(roomId).emit("chat-message", {
      from: meta.username,
      text: text.slice(0, 300),
      at: Date.now(),
    });
  });

  socket.on("seriousness-update", ({ roomId, value }) => {
    // forward opponent meter to peer for accurate remote display
    socket.to(roomId).emit("opponent-seriousness", { value });
  });

  socket.on("cracked", ({ roomId, at }) => {
    const meta = playerMeta.get(socket.id) || {};
    socket.to(roomId).emit("opponent-cracked", { at, username: meta.username });
  });

  socket.on("leave-match", () => {
    leaveRoom(socket);
    broadcastStats();
  });

  /* ---- DISCONNECT ---- */
  socket.on("disconnect", () => {
    console.log(`[-] ${socket.id}`);
    removeFromQueues(socket.id);
    // Clean any friend rooms hosted by them
    for (const [code, fr] of friendRooms) {
      if (fr.hostId === socket.id || fr.guestId === socket.id) friendRooms.delete(code);
    }
    leaveRoom(socket);
    playerMeta.delete(socket.id);
    broadcastStats();
  });
});

/* Heartbeat so clients see live counts even when no event fires */
setInterval(broadcastStats, 4000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🎭  LaughMeggle running → http://localhost:${PORT}\n`);
});
