import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

export default function Chat({ messages, disabled, disabledReason, onSend, lang }) {
  const [text, setText] = useState("");
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  function submit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText("");
  }

  return (
    <div className="chat">
      <div className="chat-list" ref={listRef}>
        {messages.map((m, i) => (
          <div key={i} className={"chat-msg" + (m.correct ? " correct" : "") + (m.system ? " system" : "")}>
            {!m.system && <span className="chat-name">{m.name}: </span>}
            <span>{m.text}</span>
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={disabled ? disabledReason : t(lang, "guessPlaceholder")}
          disabled={disabled}
          maxLength={100}
        />
        <button type="submit" disabled={disabled || !text.trim()}>
          {t(lang, "send")}
        </button>
      </form>
    </div>
  );
}
