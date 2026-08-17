import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { existsSync } from "fs";

import {
  createRoom,
  getRoom,
  addPlayer,
  markDisconnected,
  connectedPlayers,
  teamMembers,
  autoBalanceTeams,
  setPlayerTeam,
  nextDrawerId,
  roomSnapshot,
} from "./rooms.js";
import { pickWordChoices, pickHintIndex, isCorrectGuess, calcGuesserPoints, calcDrawerPointsForGuess } from "./game.js";
import { containsBadWords } from "./wordFilter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;
const CHOOSE_TIMEOUT_MS = 12000;
const ROUND_END_PAUSE_MS = 5000;

const app = express();
app.use(cors());
const clientDist = path.join(__dirname, "..", "client", "dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
}
app.get("/health", (req, res) => res.json({ ok: true }));
if (existsSync(clientDist)) {
  app.get(/(.*)/, (req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } });

// ---------- generic turn-context helpers ----------
// teamKey is null for solo mode (whole room is one context), or "A"/"B" for team mode.

function getTurn(room, teamKey) {
  return teamKey ? room.round?.[teamKey] : room.currentTurn;
}

function setTurn(room, teamKey, turn) {
  if (teamKey) {
    if (!room.round) room.round = { A: null, B: null };
    room.round[teamKey] = turn;
  } else {
    room.currentTurn = turn;
  }
}

function eligiblePlayers(room, teamKey) {
  return teamKey ? teamMembers(room, teamKey) : connectedPlayers(room);
}

function broadcastTarget(room, teamKey) {
  return teamKey ? `${room.code}:${teamKey}` : room.code;
}

function tKey(teamKey, name) {
  return teamKey ? `${teamKey}_${name}` : name;
}

/** Finds the turn context (null=solo, "A"/"B"=team) where socketId is currently the drawer. undefined = not a drawer anywhere. */
function findDrawerContext(room, socketId) {
  if (room.mode === "teams") {
    if (room.round?.A?.drawerId === socketId) return "A";
    if (room.round?.B?.drawerId === socketId) return "B";
    return undefined;
  }
  if (room.currentTurn?.drawerId === socketId) return null;
  return undefined;
}

function joinTeamRooms(room) {
  for (const player of room.players.values()) {
    if (!player.connected || !player.team) continue;
    const s = io.sockets.sockets.get(player.id);
    if (s) s.join(`${room.code}:${player.team}`);
  }
}

// ---------- broadcast / timers ----------

function broadcastRoom(room) {
  for (const player of room.players.values()) {
    io.to(player.id).emit("room:update", roomSnapshot(room, player.id));
  }
}

function clearTimer(room, key) {
  if (room.timers[key]) {
    clearTimeout(room.timers[key]);
    delete room.timers[key];
  }
}

function clearTurnTimers(room, teamKey) {
  clearTimer(room, tKey(teamKey, "choose"));
  clearTimer(room, tKey(teamKey, "hint"));
  clearTimer(room, tKey(teamKey, "end"));
}

function clearAllTimers(room) {
  for (const key of Object.keys(room.timers)) clearTimer(room, key);
}

// ---------- turn lifecycle (shared by solo + both teams) ----------

function startTurnFor(room, teamKey) {
  clearTurnTimers(room, teamKey);
  const players = eligiblePlayers(room, teamKey);
  if (players.length < 2) {
    setTurn(room, teamKey, null);
    broadcastRoom(room);
    return;
  }

  const drawerId = nextDrawerId(room, teamKey);
  const choices = pickWordChoices(room.language, room.usedWords, 3);
  room.turnCounter += 1;
  setTurn(room, teamKey, {
    id: room.turnCounter,
    drawerId,
    phase: "choosing",
    choices,
    word: null,
    revealedIndexes: new Set(),
    guessedIds: new Set(),
    guessOrder: [],
    strokeOrder: [],
    strokesById: new Map(),
    startedAt: null,
    endsAt: null,
  });
  broadcastRoom(room);

  room.timers[tKey(teamKey, "choose")] = setTimeout(() => {
    const t = getTurn(room, teamKey);
    if (t && t.phase === "choosing") chooseWordFor(room, teamKey, t.choices[0]);
  }, CHOOSE_TIMEOUT_MS);
}

function chooseWordFor(room, teamKey, word) {
  const turn = getTurn(room, teamKey);
  if (!turn || turn.phase !== "choosing") return;
  if (!turn.choices.includes(word)) word = turn.choices[0];

  clearTimer(room, tKey(teamKey, "choose"));
  turn.word = word;
  turn.phase = "drawing";
  turn.startedAt = Date.now();
  turn.endsAt = turn.startedAt + room.drawSeconds * 1000;
  room.usedWords.add(word);
  broadcastRoom(room);

  room.timers[tKey(teamKey, "hint")] = setTimeout(() => giveHintFor(room, teamKey), Math.floor((room.drawSeconds * 1000) / 2));
  room.timers[tKey(teamKey, "end")] = setTimeout(() => endTurnFor(room, teamKey), room.drawSeconds * 1000);
}

function giveHintFor(room, teamKey) {
  const turn = getTurn(room, teamKey);
  if (!turn || turn.phase !== "drawing") return;
  const idx = pickHintIndex(turn.word, turn.revealedIndexes);
  if (idx === -1) return;
  turn.revealedIndexes.add(idx);
  broadcastRoom(room);
}

function endTurnFor(room, teamKey) {
  const turn = getTurn(room, teamKey);
  if (!turn || turn.phase === "ended") return;
  clearTurnTimers(room, teamKey);
  turn.phase = "ended";
  broadcastRoom(room);

  if (room.mode === "teams") {
    const otherKey = teamKey === "A" ? "B" : "A";
    const otherTurn = getTurn(room, otherKey);
    if (!otherTurn || otherTurn.phase === "ended") {
      scheduleNextRoundTeams(room);
    }
  } else {
    scheduleNextRoundSolo(room);
  }
}

function scheduleNextRoundSolo(room) {
  if (room.timers.next) return;
  const winner = connectedPlayers(room).find((p) => p.score >= room.targetScore);
  room.timers.next = setTimeout(() => {
    delete room.timers.next;
    if (winner) endGameSolo(room, winner);
    else startTurnFor(room, null);
  }, ROUND_END_PAUSE_MS);
}

function scheduleNextRoundTeams(room) {
  if (room.timers.next) return;
  const winnerTeam = room.teams.A.score >= room.targetScore ? "A" : room.teams.B.score >= room.targetScore ? "B" : null;
  room.timers.next = setTimeout(() => {
    delete room.timers.next;
    if (winnerTeam) {
      endGameTeams(room, winnerTeam);
    } else {
      startTurnFor(room, "A");
      startTurnFor(room, "B");
    }
  }, ROUND_END_PAUSE_MS);
}

function endGameSolo(room, winnerPlayer) {
  clearAllTimers(room);
  room.status = "gameOver";
  room.currentTurn = null;
  broadcastRoom(room);
  io.to(room.code).emit("game:over", {
    mode: "solo",
    winnerName: winnerPlayer.name,
    finalScores: connectedPlayers(room)
      .map((p) => ({ id: p.id, name: p.name, score: p.score }))
      .sort((a, b) => b.score - a.score),
  });
}

function endGameTeams(room, winnerTeamKey) {
  clearAllTimers(room);
  room.status = "gameOver";
  room.round = null;
  broadcastRoom(room);
  io.to(room.code).emit("game:over", {
    mode: "teams",
    winnerTeam: winnerTeamKey,
    teamScores: { A: room.teams.A.score, B: room.teams.B.score },
    finalScores: connectedPlayers(room)
      .map((p) => ({ id: p.id, name: p.name, score: p.score, team: p.team }))
      .sort((a, b) => b.score - a.score),
  });
}

// ---------- socket wiring ----------

io.on("connection", (socket) => {
  socket.on("room:create", (payload, ack) => {
    try {
      const room = createRoom({
        hostSocketId: socket.id,
        hostName: payload?.name,
        language: payload?.language,
        drawSeconds: Number(payload?.drawSeconds),
        targetScore: Number(payload?.targetScore),
      });
      socket.join(room.code);
      ack?.({ ok: true, roomCode: room.code, playerId: socket.id });
      broadcastRoom(room);
    } catch (err) {
      ack?.({ ok: false, error: "تعذر إنشاء الغرفة" });
    }
  });

  socket.on("room:join", (payload, ack) => {
    const room = getRoom(payload?.roomCode);
    if (!room) return ack?.({ ok: false, error: "الغرفة غير موجودة" });
    if (connectedPlayers(room).length >= 10) return ack?.({ ok: false, error: "الغرفة ممتلئة (10 لاعبين كحد أقصى)" });

    const player = addPlayer(room, socket.id, payload?.name);
    socket.join(room.code);
    if (room.mode === "teams" && room.status !== "lobby" && player.team) {
      socket.join(`${room.code}:${player.team}`);
    }
    ack?.({ ok: true, roomCode: room.code, playerId: socket.id });
    broadcastRoom(room);

    // Late joiner mid-drawing: sync whatever is currently on the relevant canvas(es).
    const contexts = room.mode === "teams" ? [player.team] : [null];
    for (const ctx of contexts) {
      const turn = getTurn(room, ctx);
      if (turn && turn.phase === "drawing") {
        const strokes = [...turn.strokesById.entries()].map(([strokeId, points]) => ({ strokeId, points }));
        socket.emit("draw:sync", { strokes });
      }
    }
  });

  socket.on("room:setMode", ({ mode } = {}) => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.hostId !== socket.id || room.status !== "lobby") return;
    if (mode !== "solo" && mode !== "teams") return;
    room.mode = mode;
    if (mode === "teams") {
      autoBalanceTeams(room);
    } else {
      for (const p of room.players.values()) p.team = null;
    }
    broadcastRoom(room);
  });

  socket.on("team:setPlayerTeam", ({ playerId, team } = {}) => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.hostId !== socket.id || room.status !== "lobby" || room.mode !== "teams") return;
    setPlayerTeam(room, playerId, team);
    broadcastRoom(room);
  });

  socket.on("team:shuffle", () => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.hostId !== socket.id || room.status !== "lobby" || room.mode !== "teams") return;
    for (const p of room.players.values()) p.team = null;
    autoBalanceTeams(room);
    broadcastRoom(room);
  });

  socket.on("room:updateSettings", (payload = {}) => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.hostId !== socket.id || room.status !== "lobby") return;
    if (payload.language === "ar" || payload.language === "en") room.language = payload.language;
    if (Number.isFinite(Number(payload.drawSeconds))) {
      room.drawSeconds = Math.min(180, Math.max(30, Number(payload.drawSeconds)));
    }
    if (Number.isFinite(Number(payload.targetScore))) {
      room.targetScore = Math.min(1000, Math.max(20, Number(payload.targetScore)));
    }
    broadcastRoom(room);
  });

  socket.on("room:start", () => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.hostId !== socket.id || room.status !== "lobby") return;

    if (room.mode === "teams") {
      const aCount = teamMembers(room, "A").length;
      const bCount = teamMembers(room, "B").length;
      if (aCount < 2 || bCount < 2) return;
      room.status = "playing";
      joinTeamRooms(room);
      startTurnFor(room, "A");
      startTurnFor(room, "B");
    } else {
      if (connectedPlayers(room).length < 2) return;
      room.status = "playing";
      startTurnFor(room, null);
    }
  });

  socket.on("turn:chooseWord", ({ word } = {}) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    const ctx = findDrawerContext(room, socket.id);
    if (ctx === undefined) return;
    const turn = getTurn(room, ctx);
    if (!turn || turn.phase !== "choosing") return;
    chooseWordFor(room, ctx, word);
  });

  socket.on("draw:point", (point) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    const ctx = findDrawerContext(room, socket.id);
    if (ctx === undefined) return;
    const turn = getTurn(room, ctx);
    if (!turn || turn.phase !== "drawing" || !point?.strokeId) return;
    if (!turn.strokesById.has(point.strokeId)) turn.strokesById.set(point.strokeId, []);
    turn.strokesById.get(point.strokeId).push(point);
    socket.to(broadcastTarget(room, ctx)).emit("draw:point", point);
  });

  socket.on("draw:strokeEnd", ({ strokeId } = {}) => {
    const room = findRoomBySocket(socket.id);
    if (!room || !strokeId) return;
    const ctx = findDrawerContext(room, socket.id);
    if (ctx === undefined) return;
    const turn = getTurn(room, ctx);
    if (!turn) return;
    if (!turn.strokeOrder.includes(strokeId)) turn.strokeOrder.push(strokeId);
    socket.to(broadcastTarget(room, ctx)).emit("draw:strokeEnd", { strokeId });
  });

  socket.on("draw:undo", () => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    const ctx = findDrawerContext(room, socket.id);
    if (ctx === undefined) return;
    const turn = getTurn(room, ctx);
    if (!turn || !turn.strokeOrder.length) return;
    const lastId = turn.strokeOrder.pop();
    turn.strokesById.delete(lastId);
    io.to(broadcastTarget(room, ctx)).emit("draw:removeStroke", { strokeId: lastId });
  });

  socket.on("draw:clear", () => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    const ctx = findDrawerContext(room, socket.id);
    if (ctx === undefined) return;
    const turn = getTurn(room, ctx);
    if (!turn) return;
    turn.strokeOrder = [];
    turn.strokesById.clear();
    io.to(broadcastTarget(room, ctx)).emit("draw:clearAll");
  });

  socket.on("chat:guess", ({ text } = {}) => {
    const room = findRoomBySocket(socket.id);
    const player = room?.players.get(socket.id);
    if (!room || !player) return;
    const trimmed = (text || "").toString().trim().slice(0, 100);
    if (!trimmed) return;

    if (containsBadWords(trimmed)) {
      socket.emit("chat:blocked", { reason: "الرسالة تحتوي كلمات غير لائقة" });
      return;
    }

    const ctx = room.mode === "teams" ? player.team : null;
    if (room.mode === "teams" && !ctx) return; // no team yet, can't participate
    const turn = getTurn(room, ctx);
    const target = broadcastTarget(room, ctx);

    const canGuess = turn && turn.phase === "drawing" && turn.drawerId !== socket.id && !turn.guessedIds.has(socket.id);

    if (canGuess && isCorrectGuess(trimmed, turn.word)) {
      const remainingRatio = (turn.endsAt - Date.now()) / (room.drawSeconds * 1000);
      const isFirst = turn.guessOrder.length === 0;
      const guessersCount = eligiblePlayers(room, ctx).length - 1;
      const points = calcGuesserPoints(remainingRatio, isFirst, guessersCount);
      turn.guessedIds.add(socket.id);
      turn.guessOrder.push(socket.id);
      player.score += points;

      const drawer = room.players.get(turn.drawerId);
      const drawerPoints = calcDrawerPointsForGuess(points);
      if (drawer) drawer.score += drawerPoints;

      if (room.mode === "teams" && ctx) {
        room.teams[ctx].score += points + drawerPoints;
      }

      io.to(target).emit("turn:correctGuess", {
        playerId: player.id,
        playerName: player.name,
        points,
        rank: turn.guessOrder.length,
      });
      io.to(target).emit("chat:message", {
        playerId: player.id,
        name: player.name,
        text: "خمّن الكلمة الصحيحة! 🎉",
        correct: true,
      });
      broadcastRoom(room);

      const guessersNeeded = eligiblePlayers(room, ctx).length - 1;
      if (turn.guessedIds.size >= guessersNeeded) {
        endTurnFor(room, ctx);
      }
    } else {
      io.to(target).emit("chat:message", {
        playerId: player.id,
        name: player.name,
        text: trimmed,
        correct: false,
      });
    }
  });

  socket.on("room:rematch", () => {
    const room = findRoomBySocket(socket.id);
    if (!room || room.hostId !== socket.id) return;
    clearAllTimers(room);
    room.status = "lobby";
    room.currentTurn = null;
    room.round = null;
    room.usedWords.clear();
    room.turnIndex = -1;
    room.teams.A.score = 0;
    room.teams.A.turnIndex = -1;
    room.teams.B.score = 0;
    room.teams.B.turnIndex = -1;
    for (const p of room.players.values()) p.score = 0;
    broadcastRoom(room);
  });

  socket.on("disconnect", () => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    markDisconnected(room, socket.id);
    const ctx = findDrawerContext(room, socket.id);
    if (ctx !== undefined) {
      endTurnFor(room, ctx);
    } else {
      broadcastRoom(room);
    }
  });

  function findRoomBySocket(socketId) {
    for (const roomCode of socket.rooms) {
      const room = getRoom(roomCode);
      if (room) return room;
    }
    return null;
  }
});

httpServer.listen(PORT, () => {
  console.log(`draw-and-guess server running on http://localhost:${PORT}`);
});
