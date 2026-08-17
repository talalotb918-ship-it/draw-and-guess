import { useCallback, useEffect, useState } from "react";
import { socket } from "./socket";
import { t } from "./i18n";
import { unlockAudio, playCorrect, playVictory, playHint } from "./sound";
import Home from "./pages/Home";
import Lobby from "./pages/Lobby";
import GameRoom from "./pages/GameRoom";
import Results from "./pages/Results";

function getRoomCodeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return (params.get("room") || "").toUpperCase() || null;
}

function countRevealed(word) {
  if (!word) return 0;
  return word.split("").filter((c) => c !== "_" && c !== " ").length;
}

function activeTurn(snapshot) {
  if (!snapshot) return null;
  return snapshot.mode === "teams" ? snapshot.round?.myTurn : snapshot.turn;
}

export default function App() {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [room, setRoom] = useState(null);
  const [meId, setMeId] = useState(null);
  const [error, setError] = useState("");
  const [chat, setChat] = useState([]);
  const [correctPopup, setCorrectPopup] = useState(null);
  const [finalResult, setFinalResult] = useState(null);
  const [homeLang, setHomeLang] = useState("ar");

  const lang = room?.language || homeLang;
  const presetRoomCode = getRoomCodeFromUrl();

  useEffect(() => {
    document.documentElement.lang = lang === "ar" ? "ar" : "en";
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = t(lang, "appName");
  }, [lang]);

  useEffect(() => {
    socket.connect();

    function onConnect() {
      setConnected(true);
      setMeId(socket.id);
    }
    function onDisconnect() {
      setConnected(false);
    }
    function onRoomUpdate(snapshot) {
      setRoom((prev) => {
        const prevTurn = activeTurn(prev);
        const nextTurn = activeTurn(snapshot);
        const prevRevealed = countRevealed(prevTurn?.maskedWord);
        const nextRevealed = countRevealed(nextTurn?.maskedWord);
        if (
          prevTurn?.id === nextTurn?.id &&
          nextTurn?.phase === "drawing" &&
          nextRevealed > prevRevealed &&
          prevRevealed > 0
        ) {
          playHint();
        }
        if (nextTurn?.id !== prevTurn?.id) {
          setChat([]);
        }
        return snapshot;
      });
    }
    function onChatMessage(msg) {
      setChat((c) => [...c.slice(-59), msg]);
    }
    function onChatBlocked({ reason }) {
      setError(reason);
      setTimeout(() => setError(""), 2500);
    }
    function onCorrectGuess(payload) {
      playCorrect();
      setCorrectPopup(payload);
      setTimeout(() => setCorrectPopup(null), 2200);
    }
    function onGameOver(payload) {
      playVictory();
      setFinalResult(payload);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room:update", onRoomUpdate);
    socket.on("chat:message", onChatMessage);
    socket.on("chat:blocked", onChatBlocked);
    socket.on("turn:correctGuess", onCorrectGuess);
    socket.on("game:over", onGameOver);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room:update", onRoomUpdate);
      socket.off("chat:message", onChatMessage);
      socket.off("chat:blocked", onChatBlocked);
      socket.off("turn:correctGuess", onCorrectGuess);
      socket.off("game:over", onGameOver);
    };
  }, []);

  const handleCreate = useCallback((name) => {
    unlockAudio();
    setConnecting(true);
    setError("");
    socket.emit("room:create", { name }, (res) => {
      setConnecting(false);
      if (!res?.ok) return setError(res?.error || "خطأ");
      window.history.replaceState({}, "", `?room=${res.roomCode}`);
    });
  }, []);

  const handleJoin = useCallback((name, roomCode) => {
    unlockAudio();
    setConnecting(true);
    setError("");
    socket.emit("room:join", { name, roomCode }, (res) => {
      setConnecting(false);
      if (!res?.ok) return setError(res?.error || "خطأ");
      window.history.replaceState({}, "", `?room=${res.roomCode}`);
    });
  }, []);

  const handleUpdateSettings = useCallback((patch) => {
    socket.emit("room:updateSettings", patch);
  }, []);
  const handleSetMode = useCallback((mode) => socket.emit("room:setMode", { mode }), []);
  const handleSetPlayerTeam = useCallback((playerId, team) => socket.emit("team:setPlayerTeam", { playerId, team }), []);
  const handleShuffleTeams = useCallback(() => socket.emit("team:shuffle"), []);

  const handleStart = useCallback(() => socket.emit("room:start"), []);
  const handleChooseWord = useCallback((word) => socket.emit("turn:chooseWord", { word }), []);
  const handleSendGuess = useCallback((text) => socket.emit("chat:guess", { text }), []);
  const handleRematch = useCallback(() => {
    setFinalResult(null);
    socket.emit("room:rematch");
  }, []);
  const handleBackHome = useCallback(() => {
    window.history.replaceState({}, "", window.location.pathname);
    window.location.reload();
  }, []);

  if (!room) {
    return (
      <Home
        lang={homeLang}
        setLang={setHomeLang}
        presetRoomCode={presetRoomCode}
        onCreate={handleCreate}
        onJoin={handleJoin}
        error={error}
        connecting={connecting || !connected}
      />
    );
  }

  if (finalResult) {
    return (
      <Results
        finalResult={finalResult}
        isHost={room.hostId === meId}
        lang={lang}
        onRematch={handleRematch}
        onBackHome={handleBackHome}
      />
    );
  }

  if (room.status === "lobby") {
    return (
      <Lobby
        room={room}
        meId={meId}
        lang={lang}
        onUpdateSettings={handleUpdateSettings}
        onSetMode={handleSetMode}
        onSetPlayerTeam={handleSetPlayerTeam}
        onShuffleTeams={handleShuffleTeams}
        onStart={handleStart}
      />
    );
  }

  return (
    <GameRoom
      room={room}
      meId={meId}
      lang={lang}
      chat={chat}
      correctPopup={correctPopup}
      toast={error}
      onChooseWord={handleChooseWord}
      onSendGuess={handleSendGuess}
    />
  );
}
