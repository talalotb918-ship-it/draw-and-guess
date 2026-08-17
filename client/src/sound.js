// All sound effects are synthesized on the fly with the Web Audio API —
// no external audio files to download or license.

let ctx;

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/** Call this from a user-gesture handler (e.g. the create/join button) to unlock audio on mobile. */
export function unlockAudio() {
  getCtx();
}

function tone({ freq, duration = 0.15, type = "sine", startTime = 0, gain = 0.2, endFreq }) {
  const audioCtx = getCtx();
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  osc.type = type;
  const t0 = audioCtx.currentTime + startTime;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
  gainNode.gain.setValueAtTime(gain, t0);
  gainNode.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gainNode).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

export function playCorrect() {
  tone({ freq: 660, duration: 0.12, type: "triangle", gain: 0.22 });
  tone({ freq: 990, duration: 0.2, startTime: 0.1, type: "triangle", gain: 0.22 });
}

export function playTick() {
  tone({ freq: 900, duration: 0.05, type: "square", gain: 0.07 });
}

export function playRoundStart() {
  tone({ freq: 440, duration: 0.14, type: "sine", gain: 0.18 });
  tone({ freq: 660, duration: 0.22, startTime: 0.12, type: "sine", gain: 0.18 });
}

export function playHint() {
  tone({ freq: 520, duration: 0.18, type: "sine", gain: 0.15, endFreq: 780 });
}

export function playVictory() {
  [523, 659, 784, 1046].forEach((freq, i) =>
    tone({ freq, duration: 0.28, startTime: i * 0.16, type: "triangle", gain: 0.25 })
  );
}
