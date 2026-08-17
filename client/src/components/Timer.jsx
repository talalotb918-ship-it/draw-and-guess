import { useEffect, useRef, useState } from "react";
import { playTick } from "../sound";

// remainingMs comes from the SERVER (recomputed on every broadcast using only the
// server's own clock). We anchor it to the client's local performance.now() and count
// down from there — this avoids ever comparing the phone's wall clock against the
// server/PC's wall clock, which can be skewed by minutes and produced bogus countdowns.
export default function Timer({ remainingMs, totalSeconds, turnId }) {
  const [remaining, setRemaining] = useState(Math.round((remainingMs ?? 0) / 1000));
  const anchorRef = useRef({ perf: 0, ms: 0 });
  const lastWholeSecondRef = useRef(null);

  useEffect(() => {
    if (remainingMs == null) return;
    anchorRef.current = { perf: performance.now(), ms: remainingMs };
  }, [remainingMs, turnId]);

  useEffect(() => {
    if (remainingMs == null) return;
    let raf;
    const tick = () => {
      const { perf, ms } = anchorRef.current;
      const elapsed = performance.now() - perf;
      const remainMs = Math.max(0, ms - elapsed);
      const remainSec = Math.ceil(remainMs / 1000);
      setRemaining(remainSec);
      if (remainSec <= 10 && remainSec > 0 && remainSec !== lastWholeSecondRef.current) {
        lastWholeSecondRef.current = remainSec;
        playTick();
      }
      if (remainMs > 0) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [remainingMs, turnId]);

  const total = totalSeconds || 1;
  const ratio = Math.max(0, Math.min(1, remaining / total));
  const low = remaining <= 10;

  return (
    <div className="timer">
      <div className="timer-bar-bg">
        <div className={"timer-bar-fill" + (low ? " low" : "")} style={{ width: `${ratio * 100}%` }} />
      </div>
      <span className={"timer-text" + (low ? " low" : "")}>{remaining}</span>
    </div>
  );
}
