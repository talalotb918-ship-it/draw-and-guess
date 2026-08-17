import { t } from "../i18n";

export default function Results({ finalResult, isHost, lang, onRematch, onBackHome }) {
  if (!finalResult) return null;
  const isTeams = finalResult.mode === "teams";
  const winnerLabel = isTeams
    ? t(lang, "winningTeamIs", { name: finalResult.winnerTeam === "A" ? t(lang, "teamA") : t(lang, "teamB") })
    : t(lang, "winnerIs", { name: finalResult.winnerName });

  return (
    <div className="screen results-screen">
      <h1 className="logo">🎉 {t(lang, "gameOver")}</h1>
      <p className="winner-line">{winnerLabel}</p>

      {isTeams && (
        <div className="card">
          <h3>{t(lang, "teamScoresTitle")}</h3>
          <div className="team-scores-bar">
            <div className={"team-score-chip team-a" + (finalResult.winnerTeam === "A" ? " mine" : "")}>
              <span>{t(lang, "teamA")}</span>
              <b>{finalResult.teamScores.A}</b>
            </div>
            <div className={"team-score-chip team-b" + (finalResult.winnerTeam === "B" ? " mine" : "")}>
              <span>{t(lang, "teamB")}</span>
              <b>{finalResult.teamScores.B}</b>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h3>{t(lang, "finalScores")}</h3>
        <ol className="final-scores">
          {finalResult.finalScores.map((p) => (
            <li key={p.id}>
              <span>
                {p.name}
                {isTeams && <span className={"badge " + (p.team === "A" ? "team-a-badge" : "team-b-badge")}>{p.team}</span>}
              </span>
              <span>{p.score}</span>
            </li>
          ))}
        </ol>
      </div>

      {isHost ? (
        <button type="button" className="primary-btn" onClick={onRematch}>
          🔁 {t(lang, "playAgain")}
        </button>
      ) : (
        <p className="muted center">{t(lang, "onlyHostCanStart")}</p>
      )}
      <button type="button" className="secondary-btn" onClick={onBackHome}>
        {t(lang, "backToHome")}
      </button>
    </div>
  );
}
