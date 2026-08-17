const rooms = new Map();
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I ambiguity

function generateRoomCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

export function createRoom({ hostSocketId, hostName, language, drawSeconds, targetScore }) {
  const code = generateRoomCode();
  const room = {
    code,
    language: language === "en" ? "en" : "ar",
    drawSeconds: Math.min(180, Math.max(30, drawSeconds || 80)),
    targetScore: Math.min(1000, Math.max(20, targetScore || 100)),
    mode: "solo", // solo | teams
    hostId: hostSocketId,
    status: "lobby", // lobby | playing | gameOver
    players: new Map(),
    playerOrder: [],
    turnIndex: -1, // solo-mode rotation cursor
    teams: {
      A: { score: 0, turnIndex: -1 },
      B: { score: 0, turnIndex: -1 },
    },
    usedWords: new Set(),
    currentTurn: null, // solo mode turn
    round: null, // teams mode: { A: turn|null, B: turn|null }
    turnCounter: 0,
    timers: {},
    createdAt: Date.now(),
  };
  rooms.set(code, room);
  addPlayer(room, hostSocketId, hostName, true);
  return room;
}

export function getRoom(code) {
  return rooms.get((code || "").toUpperCase());
}

export function deleteRoom(code) {
  rooms.delete(code);
}

export function connectedPlayers(room) {
  return [...room.players.values()].filter((p) => p.connected);
}

export function teamMembers(room, teamKey) {
  return connectedPlayers(room).filter((p) => p.team === teamKey);
}

/** Assigns any connected, unassigned players to whichever team is currently smaller. */
export function autoBalanceTeams(room) {
  for (const p of connectedPlayers(room)) {
    if (p.team === "A" || p.team === "B") continue;
    const aCount = teamMembers(room, "A").length;
    const bCount = teamMembers(room, "B").length;
    p.team = aCount <= bCount ? "A" : "B";
  }
}

export function setPlayerTeam(room, playerId, team) {
  const player = room.players.get(playerId);
  if (!player || (team !== "A" && team !== "B")) return;
  player.team = team;
}

export function addPlayer(room, socketId, name, isHost = false) {
  const safeName = (name || "لاعب").toString().trim().slice(0, 20) || "لاعب";
  const player = {
    id: socketId,
    name: safeName,
    score: 0,
    connected: true,
    isHost,
    team: null,
  };
  room.players.set(socketId, player);
  if (!room.playerOrder.includes(socketId)) room.playerOrder.push(socketId);
  if (room.mode === "teams") autoBalanceTeams(room);
  return player;
}

export function markDisconnected(room, socketId) {
  const player = room.players.get(socketId);
  if (!player) return;
  player.connected = false;
  // Host handoff if the host left
  if (room.hostId === socketId) {
    const nextHost = [...room.players.values()].find((p) => p.connected && p.id !== socketId);
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }
  }
}

/** Round-robin next drawer. teamKey null = solo (whole room); 'A'/'B' = that team only. */
export function nextDrawerId(room, teamKey) {
  const pool = teamKey
    ? room.playerOrder.filter((id) => room.players.get(id)?.connected && room.players.get(id)?.team === teamKey)
    : room.playerOrder.filter((id) => room.players.get(id)?.connected);
  if (!pool.length) return null;
  const state = teamKey ? room.teams[teamKey] : room;
  for (let step = 1; step <= pool.length; step++) {
    const idx = (state.turnIndex + step) % pool.length;
    const candidateId = pool[idx];
    state.turnIndex = idx;
    return candidateId;
  }
  return null;
}

function buildTurnView(room, turn, viewerId) {
  if (!turn) return null;
  const isDrawer = turn.drawerId === viewerId;
  const isGuessedAlready = turn.guessedIds?.has(viewerId);
  return {
    id: turn.id,
    drawerId: turn.drawerId,
    drawerName: room.players.get(turn.drawerId)?.name || "",
    phase: turn.phase, // choosing | drawing | ended
    wordLength: turn.word ? turn.word.length : 0,
    maskedWord: turn.word
      ? turn.word
          .split("")
          .map((ch, i) => (ch === " " ? " " : turn.revealedIndexes.has(i) ? ch : "_"))
          .join("")
      : "",
    word: isDrawer || isGuessedAlready || turn.phase === "ended" ? turn.word : undefined,
    choices: isDrawer && turn.phase === "choosing" ? turn.choices : undefined,
    // Computed fresh on every broadcast using the SERVER's clock only — the client never
    // compares this against its own Date.now(), avoiding phone/PC clock-skew bugs.
    remainingMs: turn.phase === "drawing" ? Math.max(0, turn.endsAt - Date.now()) : undefined,
  };
}

/** Snapshot safe to broadcast; `viewerId` gets extra secret info (own word/choices) when relevant. */
export function roomSnapshot(room, viewerId) {
  const viewer = room.players.get(viewerId);

  const base = {
    code: room.code,
    language: room.language,
    drawSeconds: room.drawSeconds,
    targetScore: room.targetScore,
    mode: room.mode,
    status: room.status,
    hostId: room.hostId,
    players: room.playerOrder
      .map((id) => room.players.get(id))
      .filter(Boolean)
      .map((p) => {
        const relevantTurn = room.mode === "teams" ? room.round?.[p.team] : room.currentTurn;
        return {
          id: p.id,
          name: p.name,
          score: p.score,
          connected: p.connected,
          isHost: p.isHost,
          team: p.team,
          isDrawing: relevantTurn?.drawerId === p.id,
          hasGuessed: !!relevantTurn?.guessedIds?.has(p.id),
        };
      }),
  };

  if (room.mode === "teams") {
    base.teams = {
      A: { score: room.teams.A.score, count: teamMembers(room, "A").length },
      B: { score: room.teams.B.score, count: teamMembers(room, "B").length },
    };
    const myTeam = viewer?.team || null;
    base.round = {
      myTeam,
      myTurn: myTeam ? buildTurnView(room, room.round?.[myTeam], viewerId) : null,
      otherTeamPhase: myTeam ? room.round?.[myTeam === "A" ? "B" : "A"]?.phase || null : null,
    };
    base.turn = null;
  } else {
    base.turn = buildTurnView(room, room.currentTurn, viewerId);
    base.teams = null;
    base.round = null;
  }

  return base;
}
