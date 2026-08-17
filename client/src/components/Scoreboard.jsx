import { t } from "../i18n";

export default function Scoreboard({ players, meId, lang }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <div className="scoreboard">
      {sorted.map((p) => (
        <div key={p.id} className={"score-row" + (p.id === meId ? " me" : "") + (!p.connected ? " offline" : "")}>
          <span className="score-name">
            {p.isDrawing && "✏️ "}
            {p.name}
            {p.isHost && <span className="badge">{t(lang, "hostBadge")}</span>}
            {p.hasGuessed && <span className="badge correct">{t(lang, "correctBadge")}</span>}
          </span>
          <span className="score-value">{p.score}</span>
        </div>
      ))}
    </div>
  );
}
