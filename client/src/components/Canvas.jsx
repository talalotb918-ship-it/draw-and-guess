import { useEffect, useRef, useState, useCallback } from "react";
import { socket } from "../socket";
import { t } from "../i18n";

const W = 800;
const H = 600;
const COLORS = [
  "#1a1a1a", "#ffffff", "#e63946", "#f4a300", "#ffd60a",
  "#2a9d8f", "#1d7be3", "#6a4c93", "#8b5a2b", "#ff8fab",
];

let idCounter = 0;
function genId() {
  idCounter += 1;
  return `${Date.now()}-${idCounter}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function Canvas({ isDrawer, canDraw, turnId, lang }) {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const strokesRef = useRef(new Map()); // strokeId -> { points: [{x,y,color,size}] }
  const activeStrokeIdRef = useRef(null);
  const activePointerIdRef = useRef(null);
  const lastEmitRef = useRef(0);

  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(6);
  const [tool, setTool] = useState("pen"); // pen | eraser

  const fillBackground = useCallback((ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
  }, []);

  const redrawAll = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    fillBackground(ctx);
    for (const stroke of strokesRef.current.values()) {
      drawStrokeSegments(ctx, stroke.points);
    }
  }, [fillBackground]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctxRef.current = ctx;
    fillBackground(ctx);
  }, [fillBackground]);

  // New round -> wipe local drawing state.
  useEffect(() => {
    strokesRef.current = new Map();
    const ctx = ctxRef.current;
    if (ctx) fillBackground(ctx);
  }, [turnId, fillBackground]);

  useEffect(() => {
    function onPoint(point) {
      let stroke = strokesRef.current.get(point.strokeId);
      if (!stroke) {
        stroke = { points: [] };
        strokesRef.current.set(point.strokeId, stroke);
      }
      stroke.points.push(point);
      const ctx = ctxRef.current;
      if (ctx) drawStrokeSegments(ctx, stroke.points, stroke.points.length - 2);
    }
    function onRemoveStroke() {
      const keys = [...strokesRef.current.keys()];
      const lastKey = keys[keys.length - 1];
      if (lastKey !== undefined) strokesRef.current.delete(lastKey);
      redrawAll();
    }
    function onClearAll() {
      strokesRef.current = new Map();
      redrawAll();
    }
    function onSync({ strokes }) {
      const map = new Map();
      for (const s of strokes || []) map.set(s.strokeId, { points: s.points || [] });
      strokesRef.current = map;
      redrawAll();
    }

    socket.on("draw:point", onPoint);
    socket.on("draw:removeStroke", onRemoveStroke);
    socket.on("draw:clearAll", onClearAll);
    socket.on("draw:sync", onSync);
    return () => {
      socket.off("draw:point", onPoint);
      socket.off("draw:removeStroke", onRemoveStroke);
      socket.off("draw:clearAll", onClearAll);
      socket.off("draw:sync", onSync);
    };
  }, [redrawAll]);

  function toNormalized(e) {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }

  function handlePointerDown(e) {
    if (!canDraw) return;
    canvasRef.current.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    const strokeId = genId();
    activeStrokeIdRef.current = strokeId;
    const { x, y } = toNormalized(e);
    const point = {
      strokeId,
      x,
      y,
      color: tool === "eraser" ? "#ffffff" : color,
      size: tool === "eraser" ? size * 2.2 : size,
    };
    strokesRef.current.set(strokeId, { points: [point] });
    const ctx = ctxRef.current;
    if (ctx) drawDot(ctx, point);
    socket.emit("draw:point", point);
  }

  function handlePointerMove(e) {
    if (!canDraw || activePointerIdRef.current !== e.pointerId) return;
    const strokeId = activeStrokeIdRef.current;
    if (!strokeId) return;
    const { x, y } = toNormalized(e);
    const point = {
      strokeId,
      x,
      y,
      color: tool === "eraser" ? "#ffffff" : color,
      size: tool === "eraser" ? size * 2.2 : size,
    };
    const stroke = strokesRef.current.get(strokeId);
    stroke.points.push(point);
    const ctx = ctxRef.current;
    if (ctx) drawStrokeSegments(ctx, stroke.points, stroke.points.length - 2);

    const now = performance.now();
    if (now - lastEmitRef.current > 28) {
      lastEmitRef.current = now;
      socket.emit("draw:point", point);
    }
  }

  function handlePointerUp(e) {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    const strokeId = activeStrokeIdRef.current;
    activeStrokeIdRef.current = null;
    if (strokeId) socket.emit("draw:strokeEnd", { strokeId });
  }

  function handleUndo() {
    socket.emit("draw:undo");
  }
  function handleClear() {
    socket.emit("draw:clear");
  }

  return (
    <div className="canvas-wrap">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className={"draw-canvas" + (canDraw ? " drawable" : "")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      {isDrawer && canDraw && (
        <div className="toolbar">
          <div className="color-row">
            {COLORS.map((c) => (
              <button type="button"
                key={c}
                className={"swatch" + (color === c && tool === "pen" ? " active" : "")}
                style={{ background: c, borderColor: c === "#ffffff" ? "#ccc" : c }}
                onClick={() => {
                  setColor(c);
                  setTool("pen");
                }}
                aria-label={c}
              />
            ))}
          </div>
          <div className="tool-row">
            <label className="brush-label">
              {t(lang, "brushSize")}
              <input
                type="range"
                min="2"
                max="26"
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
              />
            </label>
            <button type="button"
              className={"tool-btn" + (tool === "eraser" ? " active" : "")}
              onClick={() => setTool(tool === "eraser" ? "pen" : "eraser")}
            >
              🧽 {t(lang, "eraser")}
            </button>
            <button type="button" className="tool-btn" onClick={handleUndo}>
              ↩️ {t(lang, "undo")}
            </button>
            <button type="button" className="tool-btn" onClick={handleClear}>
              🗑️ {t(lang, "clear")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function drawDot(ctx, point) {
  ctx.beginPath();
  ctx.fillStyle = point.color;
  ctx.arc(point.x * W, point.y * H, (point.size || 6) / 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawStrokeSegments(ctx, points, fromIndex) {
  const start = Math.max(1, fromIndex ?? 1);
  if (points.length === 1) {
    drawDot(ctx, points[0]);
    return;
  }
  for (let i = start; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    ctx.beginPath();
    ctx.strokeStyle = b.color;
    ctx.lineWidth = b.size || 6;
    ctx.moveTo(a.x * W, a.y * H);
    ctx.lineTo(b.x * W, b.y * H);
    ctx.stroke();
  }
}
