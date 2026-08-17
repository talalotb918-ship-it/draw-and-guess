export default function MiniLeaderboard({ players, meId }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <div className="mini-leaderboard">
      {sorted.map((p) => (
        <div key={p.id} className={"mini-chip" + (p.id === meId ? " me" : "") + (!p.connected ? " offline" : "")}>
          {p.isDrawing && <span>✏️</span>}
          <span className="mini-chip-name">{p.name}</span>
          <span className="mini-chip-score">{p.score}</span>
          {p.hasGuessed && <span className="mini-chip-check">✓</span>}
        </div>
      ))}
    </div>
  );
}
