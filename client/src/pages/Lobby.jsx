import { useState } from "react";
import { t } from "../i18n";

const DRAW_SECONDS_PRESETS = [30, 45, 60, 80, 100, 120, 150, 180];
const TARGET_SCORE_PRESETS = [50, 80, 100, 150, 200, 300];

export default function Lobby({ room, meId, lang, onUpdateSettings, onSetMode, onSetPlayerTeam, onShuffleTeams, onStart }) {
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === meId;
  const isTeams = room.mode === "teams";
  const connectedCount = room.players.filter((p) => p.connected).length;
  const link = `${window.location.origin}${window.location.pathname}?room=${room.code}`;

  const teamA = room.players.filter((p) => p.team === "A");
  const teamB = room.players.filter((p) => p.team === "B");
  const canStart = isTeams ? teamA.length >= 2 && teamB.length >= 2 : connectedCount >= 2;

  function copyLink() {
    navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  function shareLink() {
    if (navigator.share) {
      navigator.share({ title: t(lang, "appName"), text: t(lang, "tagline"), url: link }).catch(() => {});
    } else {
      copyLink();
    }
  }

  return (
    <div className="screen lobby-screen">
      <h1 className="logo small">🎨 {t(lang, "appName")}</h1>
      <div className="room-code-box">{room.code}</div>

      <div className="card">
        <p className="muted">{t(lang, "shareHint")}</p>
        <div className="share-row">
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button type="button" onClick={copyLink}>{copied ? t(lang, "copied") : t(lang, "copyLink")}</button>
        </div>
        <button type="button" className="secondary-btn full" onClick={shareLink}>
          📤 {t(lang, "shareBtn")}
        </button>
      </div>

      <div className="card">
        <h3>{t(lang, "gameMode")}</h3>
        <div className="settings-row">
          <button type="button" disabled={!isHost} className={!isTeams ? "active" : ""} onClick={() => onSetMode("solo")}>
            {t(lang, "soloMode")}
          </button>
          <button type="button" disabled={!isHost} className={isTeams ? "active" : ""} onClick={() => onSetMode("teams")}>
            {t(lang, "teamsMode")}
          </button>
        </div>
      </div>

      {isTeams ? (
        <div className="card">
          <h3>{t(lang, "players")} ({connectedCount})</h3>
          <p className="muted">{t(lang, "tapToSwitchTeam")}</p>
          <div className="teams-columns">
            <div className="team-column team-a">
              <h4>{t(lang, "teamA")} ({teamA.length})</h4>
              {teamA.map((p) => (
                <button type="button"
                  key={p.id}
                  className={"team-player-chip" + (!p.connected ? " offline" : "")}
                  disabled={!isHost}
                  onClick={() => onSetPlayerTeam(p.id, "B")}
                >
                  {p.name} {p.id === meId && "(You)"}
                </button>
              ))}
            </div>
            <div className="team-column team-b">
              <h4>{t(lang, "teamB")} ({teamB.length})</h4>
              {teamB.map((p) => (
                <button type="button"
                  key={p.id}
                  className={"team-player-chip" + (!p.connected ? " offline" : "")}
                  disabled={!isHost}
                  onClick={() => onSetPlayerTeam(p.id, "A")}
                >
                  {p.name} {p.id === meId && "(You)"}
                </button>
              ))}
            </div>
          </div>
          {isHost && (
            <button type="button" className="secondary-btn full" onClick={onShuffleTeams}>
              {t(lang, "shuffleTeams")}
            </button>
          )}
          {!canStart && <p className="muted center">{t(lang, "needAtLeast2PerTeam")}</p>}
        </div>
      ) : (
        <div className="card">
          <h3>{t(lang, "players")} ({connectedCount})</h3>
          <ul className="player-list">
            {room.players.map((p) => (
              <li key={p.id} className={!p.connected ? "offline" : ""}>
                {p.name} {p.isHost && <span className="badge">{t(lang, "hostBadge")}</span>}
                {p.id === meId && " (You)"}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h3>{t(lang, "language")}</h3>
        <div className="settings-row">
          <button type="button"
            disabled={!isHost}
            className={room.language === "ar" ? "active" : ""}
            onClick={() => onUpdateSettings({ language: "ar" })}
          >
            {t(lang, "arabic")}
          </button>
          <button type="button"
            disabled={!isHost}
            className={room.language === "en" ? "active" : ""}
            onClick={() => onUpdateSettings({ language: "en" })}
          >
            {t(lang, "english")}
          </button>
        </div>

        <p className="muted preset-label">{t(lang, "drawSeconds")}: {room.drawSeconds}</p>
        <div className="preset-row">
          {DRAW_SECONDS_PRESETS.map((s) => (
            <button type="button"
              key={s}
              disabled={!isHost}
              className={room.drawSeconds === s ? "active" : ""}
              onClick={() => onUpdateSettings({ drawSeconds: s })}
            >
              {s}
            </button>
          ))}
        </div>

        <p className="muted preset-label">{t(lang, "targetScore")}: {room.targetScore}</p>
        <div className="preset-row">
          {TARGET_SCORE_PRESETS.map((s) => (
            <button type="button"
              key={s}
              disabled={!isHost}
              className={room.targetScore === s ? "active" : ""}
              onClick={() => onUpdateSettings({ targetScore: s })}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {isHost ? (
        <button type="button" className="primary-btn" disabled={!canStart} onClick={onStart}>
          🚀 {t(lang, "startGame")}
        </button>
      ) : (
        <p className="muted center">{t(lang, "onlyHostCanStart")}</p>
      )}
      {!isTeams && connectedCount < 2 && <p className="muted center">{t(lang, "needMorePlayers")}</p>}
    </div>
  );
}
