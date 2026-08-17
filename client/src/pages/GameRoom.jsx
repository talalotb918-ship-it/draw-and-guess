import Canvas from "../components/Canvas";
import Chat from "../components/Chat";
import MiniLeaderboard from "../components/MiniLeaderboard";
import Timer from "../components/Timer";
import { t } from "../i18n";

export default function GameRoom({ room, meId, lang, chat, correctPopup, toast, onChooseWord, onSendGuess }) {
  const isTeams = room.mode === "teams";
  const turn = isTeams ? room.round?.myTurn : room.turn;
  const myTeam = isTeams ? room.round?.myTeam : null;

  if (isTeams && !myTeam) {
    return (
      <div className="screen game-screen">
        <p className="muted center">{t(lang, "unassignedNote")}</p>
      </div>
    );
  }

  const me = room.players.find((p) => p.id === meId);
  const isDrawer = turn?.drawerId === meId;
  const isChoosing = turn?.phase === "choosing";
  const isDrawingPhase = turn?.phase === "drawing";
  const isEnded = turn?.phase === "ended";
  const canDraw = isDrawer && isDrawingPhase;

  let headerWord = "";
  if (turn) {
    headerWord = turn.word ? turn.word.toUpperCase() : turn.maskedWord?.split("").join(" ");
  }

  let guessDisabled = true;
  let guessDisabledReason = "";
  if (isDrawingPhase) {
    if (isDrawer) {
      guessDisabled = true;
      guessDisabledReason = t(lang, "youAreDrawing");
    } else if (me?.hasGuessed) {
      guessDisabled = true;
      guessDisabledReason = t(lang, "guessedCorrectWaiting");
    } else {
      guessDisabled = false;
    }
  }

  const otherTeamStatus = isTeams
    ? room.round?.otherTeamPhase === "drawing"
      ? t(lang, "otherTeamDrawing")
      : room.round?.otherTeamPhase === "ended"
        ? t(lang, "otherTeamDone")
        : t(lang, "otherTeamWaiting")
    : null;

  const leaderboardPlayers = isTeams ? room.players.filter((p) => p.team) : room.players;

  return (
    <div className="screen game-screen">
      {toast && <div className="error-banner floating-toast">{toast}</div>}

      {isTeams && (
        <div className="team-scores-bar">
          <div className={"team-score-chip team-a" + (myTeam === "A" ? " mine" : "")}>
            <span>{t(lang, "teamA")}</span>
            <b>{room.teams.A.score}</b>
          </div>
          <div className={"team-score-chip team-b" + (myTeam === "B" ? " mine" : "")}>
            <span>{t(lang, "teamB")}</span>
            <b>{room.teams.B.score}</b>
          </div>
        </div>
      )}

      <div className="game-top">
        <div className="round-info">
          {isDrawingPhase && <Timer remainingMs={turn.remainingMs} totalSeconds={room.drawSeconds} turnId={turn.id} />}
          <div className="word-display">
            {isChoosing
              ? isDrawer
                ? t(lang, "chooseWordTitle")
                : t(lang, "waitingDrawerChoice", { name: turn.drawerName })
              : headerWord}
          </div>
        </div>
      </div>

      <div className="status-line">
        {isDrawer && isDrawingPhase && (
          <span>
            {t(lang, "youAreDrawing")} — {t(lang, "yourWord")}: <b>{turn.word}</b>
          </span>
        )}
        {!isDrawer && isDrawingPhase && <span>{t(lang, "someoneIsDrawing", { name: turn.drawerName })}</span>}
        {isEnded && (
          <span>
            {t(lang, "theWordWas")}: <b>{turn.word}</b> — {t(lang, "nextRoundIn")}
          </span>
        )}
        {isTeams && otherTeamStatus && <span className="other-team-note"> · {otherTeamStatus}</span>}
      </div>

      {isChoosing && isDrawer && (
        <div className="word-choices">
          {turn.choices?.map((w) => (
            <button type="button" key={w} className="choice-btn" onClick={() => onChooseWord(w)}>
              {w}
            </button>
          ))}
        </div>
      )}

      <div className="game-main">
        <Canvas isDrawer={isDrawer} canDraw={canDraw} turnId={turn?.id} lang={lang} />

        {correctPopup && (
          <div className="correct-popup">
            🎉 {correctPopup.playerName} +{correctPopup.points} {t(lang, "points")}
          </div>
        )}
      </div>

      <MiniLeaderboard players={leaderboardPlayers} meId={meId} />

      <Chat
        messages={chat}
        disabled={guessDisabled}
        disabledReason={guessDisabledReason}
        onSend={onSendGuess}
        lang={lang}
      />
    </div>
  );
}
