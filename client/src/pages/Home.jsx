import { useState } from "react";
import { t } from "../i18n";

export default function Home({ lang, setLang, presetRoomCode, onCreate, onJoin, error, connecting }) {
  const [mode, setMode] = useState(presetRoomCode ? "join" : "create");
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState(presetRoomCode || "");

  function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    if (mode === "create") onCreate(name.trim());
    else onJoin(name.trim(), roomCode.trim());
  }

  return (
    <div className="screen home-screen">
      <div className="lang-toggle">
        <button type="button" className={lang === "ar" ? "active" : ""} onClick={() => setLang("ar")}>عربي</button>
        <button type="button" className={lang === "en" ? "active" : ""} onClick={() => setLang("en")}>EN</button>
      </div>

      <h1 className="logo">🎨 {t(lang, "appName")}</h1>
      <p className="tagline">{t(lang, "tagline")}</p>

      <div className="tabs">
        <button type="button" className={mode === "create" ? "active" : ""} onClick={() => setMode("create")}>
          {t(lang, "createRoom")}
        </button>
        <button type="button" className={mode === "join" ? "active" : ""} onClick={() => setMode("join")}>
          {t(lang, "joinRoom")}
        </button>
      </div>

      <form className="card form" onSubmit={submit}>
        <label>
          {t(lang, "yourName")}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t(lang, "namePlaceholder")}
            maxLength={20}
            autoFocus
          />
        </label>

        {mode === "join" && (
          <label>
            {t(lang, "roomCode")}
            <input
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder={t(lang, "roomCodePlaceholder")}
              maxLength={6}
              style={{ textTransform: "uppercase", letterSpacing: "0.15em" }}
            />
          </label>
        )}

        {error && <div className="error-banner">{error}</div>}

        <button type="submit" className="primary-btn" disabled={connecting || !name.trim() || (mode === "join" && !roomCode.trim())}>
          {connecting ? t(lang, "connecting") : mode === "create" ? t(lang, "create") : t(lang, "join")}
        </button>
      </form>
    </div>
  );
}
