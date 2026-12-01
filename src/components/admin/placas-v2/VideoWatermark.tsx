"use client"
import { useRef, useEffect, useState, useCallback } from "react"

type Color = "gris" | "blanco" | "negro"
type WMState = { x: number; y: number; w: number; op: number; col: Color }

const COL: Record<Color, string> = { gris: "#8a8a8a", blanco: "#ffffff", negro: "#111111" }
const LS_KEY = "dupla_wm2"

function loadLS(): Partial<WMState> {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || "{}") } catch { return {} }
}

const DEFAULT: WMState = { x: 0.5, y: 0.12, w: 0.42, op: 35, col: "blanco" }

export default function VideoWatermark() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const [wmState, setWmState] = useState<WMState>(() => ({ ...DEFAULT, ...loadLS() }))
  const wmRef = useRef<WMState>(wmState)
  wmRef.current = wmState

  const [hasVideo, setHasVideo] = useState(false)
  const hasVideoRef = useRef(false)
  hasVideoRef.current = hasVideo

  const [videoInfo, setVideoInfo] = useState("")
  const [playing, setPlaying] = useState(false)
  const [recording, setRecording] = useState(false)
  const recordingRef = useRef(false)
  recordingRef.current = recording

  const [progress, setProgress] = useState(0)
  const [msg, setMsg] = useState("La exportación tarda lo mismo que dura el video.")
  const [msgErr, setMsgErr] = useState(false)
  const [resultUrl, setResultUrl] = useState<string | null>(null)

  // hit-box of watermark (canvas coords) for drag detection
  const boxRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  // audio context (lazy, once per session)
  const actxRef = useRef<AudioContext | null>(null)
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null)
  // last blob for re-download
  const lastBlobRef = useRef<Blob | null>(null)
  const lastExtRef = useRef("mp4")

  function saveLS(s: WMState) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(s)) } catch {}
  }

  const patch = useCallback((p: Partial<WMState>) => {
    setWmState(prev => {
      const next = { ...prev, ...p }
      wmRef.current = next
      saveLS(next)
      return next
    })
  }, [])

  // ── Video element (created once) ─────────────────────────────────────────
  useEffect(() => {
    const v = document.createElement("video")
    v.playsInline = true
    v.crossOrigin = "anonymous"
    v.preload = "auto"
    v.onended = () => setPlaying(false)
    videoRef.current = v
    return () => { v.src = "" }
  }, [])

  // ── Render loop ──────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext("2d")!
    let raf: number

    function drawWM() {
      const s = wmRef.current
      const W = canvas.width
      const tw = s.w * W
      ctx.save()
      ctx.font = "400 100px Anton, Impact, sans-serif"
      const k = tw / ctx.measureText("DUPLA").width
      const fs = 100 * k
      const th = fs * 0.86
      const gap = fs * 0.16
      const bh = fs * 0.13
      const h = th + gap + bh
      const x0 = s.x * W - tw / 2
      const y0 = s.y * canvas.height - h / 2
      boxRef.current = { x: x0 - tw * 0.04, y: y0, w: tw * 1.08, h }
      ctx.globalAlpha = s.op / 100
      ctx.fillStyle = COL[s.col]
      ctx.font = `400 ${fs}px Anton, Impact, sans-serif`
      ctx.textBaseline = "alphabetic"
      ctx.fillText("DUPLA", x0, y0 + th)
      const by = y0 + th + gap
      const sk = bh * 0.6
      ctx.beginPath()
      ctx.moveTo(x0 - tw * 0.04 + sk, by)
      ctx.lineTo(x0 + tw * 1.04, by)
      ctx.lineTo(x0 + tw * 1.04 - sk, by + bh)
      ctx.lineTo(x0 - tw * 0.04, by + bh)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }

    function drawSample() {
      const W = canvas.width
      const H = canvas.height
      const g = ctx.createLinearGradient(0, 0, 0, H)
      g.addColorStop(0, "#1d3b7a")
      g.addColorStop(1, "#060c1e")
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = "rgba(255,255,255,.06)"
      for (let i = 0; i < 9; i++) ctx.fillRect(0, H * 0.55 + i * 60, W, 28)
      ctx.fillStyle = "#B8C2D9"
      ctx.font = "600 40px Archivo, sans-serif"
      ctx.textAlign = "center"
      ctx.fillText("Ejemplo · subí tu video", W / 2, H * 0.5)
      ctx.textAlign = "start"
    }

    function loop() {
      const v = videoRef.current
      if (hasVideoRef.current && v && v.readyState >= 2) {
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
      } else {
        drawSample()
      }
      drawWM()
      raf = requestAnimationFrame(loop)
    }

    const p = document.fonts ? document.fonts.load("400 100px Anton") : Promise.resolve([])
    p.finally(() => { raf = requestAnimationFrame(loop) })
    return () => cancelAnimationFrame(raf)
  }, [])

  // ── Pointer events (drag + pinch) ────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current!
    const pts = new Map<number, { x: number; y: number }>()
    let drag: { dx: number; dy: number } | null = null
    let pinch: { d: number; w: number } | null = null

    function toC(e: PointerEvent) {
      const r = canvas.getBoundingClientRect()
      return {
        x: (e.clientX - r.left) * canvas.width / r.width,
        y: (e.clientY - r.top) * canvas.height / r.height,
      }
    }

    function onDown(e: PointerEvent) {
      canvas.setPointerCapture(e.pointerId)
      pts.set(e.pointerId, toC(e))
      if (pts.size === 2) {
        const [a, b] = [...pts.values()]
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: wmRef.current.w }
        drag = null
        return
      }
      const p = toC(e)
      const box = boxRef.current
      const inside = box && p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h
      drag = {
        dx: inside ? wmRef.current.x * canvas.width - p.x : 0,
        dy: inside ? wmRef.current.y * canvas.height - p.y : 0,
      }
      canvas.style.cursor = "grabbing"
      if (!inside) {
        const next = { ...wmRef.current, x: p.x / canvas.width, y: p.y / canvas.height }
        wmRef.current = next
        setWmState(next)
        saveLS(next)
      }
    }

    function onMove(e: PointerEvent) {
      if (!pts.has(e.pointerId)) return
      pts.set(e.pointerId, toC(e))
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()]
        const w = Math.min(0.9, Math.max(0.08, pinch.w * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d))
        const next = { ...wmRef.current, w }
        wmRef.current = next
        setWmState(next)
        saveLS(next)
        return
      }
      if (drag) {
        const p = toC(e)
        const x = Math.min(1, Math.max(0, (p.x + drag.dx) / canvas.width))
        const y = Math.min(1, Math.max(0, (p.y + drag.dy) / canvas.height))
        const next = { ...wmRef.current, x, y }
        wmRef.current = next
        setWmState(next)
        saveLS(next)
      }
    }

    function onUp(e: PointerEvent) {
      pts.delete(e.pointerId)
      if (pts.size < 2) pinch = null
      if (!pts.size) { drag = null; canvas.style.cursor = "grab" }
    }

    function onWheel(e: WheelEvent) {
      e.preventDefault()
      const w = Math.min(0.9, Math.max(0.08, wmRef.current.w * (e.deltaY < 0 ? 1.05 : 0.95)))
      const next = { ...wmRef.current, w }
      wmRef.current = next
      setWmState(next)
      saveLS(next)
    }

    canvas.addEventListener("pointerdown", onDown)
    canvas.addEventListener("pointermove", onMove)
    canvas.addEventListener("pointerup", onUp)
    canvas.addEventListener("pointercancel", onUp)
    canvas.addEventListener("wheel", onWheel, { passive: false })

    return () => {
      canvas.removeEventListener("pointerdown", onDown)
      canvas.removeEventListener("pointermove", onMove)
      canvas.removeEventListener("pointerup", onUp)
      canvas.removeEventListener("pointercancel", onUp)
      canvas.removeEventListener("wheel", onWheel)
    }
  }, [])

  // ── Load video ───────────────────────────────────────────────────────────
  function loadVideo(file: File) {
    const videoExts = /\.(mp4|mov|avi|mkv|webm|m4v|wmv|flv|3gp|ogv|ts|mts|m2ts|mxf|asf|rm|rmvb|vob|divx|xvid)$/i
    const isVideo = file.type.startsWith("video/") || videoExts.test(file.name)
    if (!isVideo) {
      setVideoInfo("Ese archivo no es un video.")
      return
    }
    const v = videoRef.current!
    v.src = URL.createObjectURL(file)
    v.load()
    v.onloadedmetadata = () => {
      const c = canvasRef.current!
      c.width = v.videoWidth
      c.height = v.videoHeight
      setHasVideo(true)
      v.currentTime = 0
      setVideoInfo(`${file.name} · ${v.videoWidth}×${v.videoHeight} · ${Math.round(v.duration)} s`)
    }
    v.onerror = () => setVideoInfo("No se pudo abrir el video. Probá con un MP4.")
  }

  // ── Export ───────────────────────────────────────────────────────────────
  function pickMime() {
    for (const m of [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm",
    ]) {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m
    }
    return ""
  }

  async function handleExport() {
    const v = videoRef.current!
    const canvas = canvasRef.current!
    const mime = pickMime()
    if (!mime) {
      setMsgErr(true)
      setMsg("Este navegador no puede exportar video. Probá en Chrome o Safari actualizado.")
      return
    }
    const ext = mime.includes("mp4") ? "mp4" : "webm"
    setMsgErr(false)
    setRecording(true)
    setResultUrl(null)
    setProgress(0)

    try {
      if (!actxRef.current) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ActxClass = (window as any).AudioContext || (window as any).webkitAudioContext
        const actx: AudioContext = new ActxClass()
        const src = actx.createMediaElementSource(v)
        const dest = actx.createMediaStreamDestination()
        src.connect(dest)
        src.connect(actx.destination)
        actxRef.current = actx
        destRef.current = dest
      }
      await actxRef.current.resume()
    } catch {}

    const stream = canvas.captureStream(30)
    if (destRef.current) {
      destRef.current.stream.getAudioTracks().forEach(t => stream.addTrack(t))
    }

    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
    const parts: BlobPart[] = []
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
    rec.onstop = () => {
      setRecording(false)
      setPlaying(false)
      const blob = new Blob(parts, { type: mime.split(";")[0] })
      lastBlobRef.current = blob
      lastExtRef.current = ext
      const url = URL.createObjectURL(blob)
      setResultUrl(url)
      setProgress(100)
      setMsg("Video listo.")
      triggerDownload(blob, ext)
    }

    v.pause()
    v.currentTime = 0
    await new Promise<void>(r => { v.onseeked = () => r() })
    rec.start(500)
    setMsg("Exportando… no cierres esta página.")

    const tick = () => {
      if (v.duration) setProgress(100 * v.currentTime / v.duration)
      if (rec.state !== "inactive") requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)

    v.onended = () => { if (rec.state !== "inactive") rec.stop() }

    try {
      await v.play()
      setPlaying(true)
    } catch {
      rec.stop()
      setMsgErr(true)
      setMsg("No se pudo reproducir el video para exportarlo.")
    }
  }

  function triggerDownload(blob: Blob, ext: string) {
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `dupla-marca-de-agua.${ext}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  function handlePlayPause() {
    if (recordingRef.current) return
    const v = videoRef.current!
    if (v.paused) { v.play(); setPlaying(true) } else { v.pause(); setPlaying(false) }
  }

  function handleQuickPos(px: number, py: number) {
    const box = boxRef.current
    const canvas = canvasRef.current!
    const mx = box ? box.w / 2 / canvas.width + 0.03 : 0.05
    const my = box ? box.h / 2 / canvas.height + 0.03 : 0.05
    const xs = [mx, 0.5, 1 - mx]
    const ys = [my, 0.5, 1 - my]
    patch({ x: xs[px], y: ys[py] })
  }

  return (
    <div
      style={{
        background: "#0B1631",
        minHeight: "calc(100vh - 108px)",
        padding: "clamp(16px,2.5vw,36px) max(4vw,16px)",
        color: "#fff",
        fontFamily: "Archivo, system-ui, sans-serif",
        boxSizing: "border-box",
      }}
    >
      {/* Title */}
      <h1 style={{ font: "400 clamp(26px,3.5vw,42px)/1.05 Anton, Impact, sans-serif", letterSpacing: ".01em", margin: "0 0 6px" }}>
        Marca de agua Dupla
      </h1>
      {/* Stripe (AR + BR flags) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", width: 160, height: 6, margin: "0 0 10px", transform: "skewX(-8deg)" }}>
        {["#74ACDF", "#fff", "#74ACDF", "#009C3B", "#FFDF00", "#009C3B"].map((c, i) => (
          <span key={i} style={{ background: c, display: "block" }} />
        ))}
      </div>
      <p style={{ color: "#B8C2D9", margin: "0 0 20px", fontSize: 14, maxWidth: "60ch" }}>
        Subí un video, arrastrá el logo a donde quieras, ajustá tamaño y transparencia, y exportá con la marca de agua.
      </p>

      {/* Grid: stage + rack */}
      <div
        className="vwm-grid"
        style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) min(340px,100%)", gap: 20, alignItems: "start" }}
      >
        {/* Stage */}
        <section
          style={{ background: "#060c1e", border: "1px solid rgba(255,255,255,.14)", borderRadius: 14, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div
            style={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "center", background: "#000", borderRadius: 8, overflow: "hidden", minHeight: 260 }}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadVideo(f) }}
          >
            <canvas
              ref={canvasRef}
              width={1080}
              height={1350}
              style={{ display: "block", maxWidth: "100%", maxHeight: "72vh", touchAction: "none", cursor: "grab" }}
              aria-label="Vista previa del video con la marca de agua"
            />
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button
              disabled={!hasVideo || recording}
              onClick={handlePlayPause}
              style={btnSt(!hasVideo || recording)}
            >
              {playing ? "❚❚ Pausa" : "▶ Reproducir"}
            </button>
            <span style={{ color: "#B8C2D9", fontSize: 13 }}>
              {videoInfo || "Subí un video o arrastralo acá. El logo se mueve con el dedo o el mouse."}
            </span>
          </div>
        </section>

        {/* Rack */}
        <aside style={{ background: "#111f45", border: "1px solid rgba(255,255,255,.14)", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Video file */}
          <div>
            <p style={rackLabel}>Video</p>
            <label style={{ position: "relative", overflow: "hidden", display: "block" }}>
              <span style={{ ...mainBtnSt(false), display: "block", textAlign: "center" }}>Elegir video</span>
              <input
                type="file"
                accept="video/*,.mp4,.mov,.avi,.mkv,.webm,.m4v,.wmv,.flv,.3gp,.ts,.mts"
                style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
                onChange={e => { const f = e.target.files?.[0]; if (f) loadVideo(f) }}
              />
            </label>
          </div>

          {/* Size */}
          <div>
            <label style={{ display: "flex", justifyContent: "space-between", fontSize: 15, marginBottom: 6 }}>
              Tamaño <b style={{ fontVariantNumeric: "tabular-nums" }}>{Math.round(wmState.w * 100)}%</b>
            </label>
            <input
              type="range" min={8} max={90} step={1}
              value={Math.round(wmState.w * 100)}
              onChange={e => patch({ w: +e.target.value / 100 })}
              style={{ width: "100%", accentColor: "#F2B632", height: 28 }}
            />
          </div>

          {/* Opacity */}
          <div>
            <label style={{ display: "flex", justifyContent: "space-between", fontSize: 15, marginBottom: 6 }}>
              Transparencia <b style={{ fontVariantNumeric: "tabular-nums" }}>{wmState.op}%</b>
            </label>
            <input
              type="range" min={5} max={100} step={1}
              value={wmState.op}
              onChange={e => patch({ op: +e.target.value })}
              style={{ width: "100%", accentColor: "#F2B632", height: 28 }}
            />
          </div>

          {/* Color */}
          <div>
            <p style={rackLabel}>Color</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
              {(["gris", "blanco", "negro"] as Color[]).map(c => (
                <button key={c} onClick={() => patch({ col: c })} style={segBtnSt(wmState.col === c)}>
                  {c.charAt(0).toUpperCase() + c.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Quick position */}
          <div>
            <p style={rackLabel}>Ubicación rápida</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
              {[["↖","0,0"],["↑","1,0"],["↗","2,0"],["←","0,1"],["•","1,1"],["→","2,1"],["↙","0,2"],["↓","1,2"],["↘","2,2"]].map(([lbl, pos]) => (
                <button
                  key={pos}
                  onClick={() => { const [px, py] = pos.split(",").map(Number); handleQuickPos(px, py) }}
                  style={btnSt(false)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Export */}
          <div>
            <button
              disabled={!hasVideo || recording}
              onClick={handleExport}
              style={mainBtnSt(!hasVideo || recording)}
            >
              {recording ? "Exportando…" : "Exportar video"}
            </button>
            {/* Progress bar */}
            <div style={{ height: 8, background: "rgba(255,255,255,.1)", borderRadius: 8, overflow: "hidden", marginTop: 10 }}>
              <div style={{ height: "100%", width: `${progress}%`, background: "#F2B632", transition: "width .3s" }} />
            </div>
            <p style={{ fontSize: 13, color: msgErr ? "#ff8a7a" : "#B8C2D9", minHeight: "1.4em", margin: "6px 0 0" }}>
              {msg}
            </p>
            {resultUrl && (
              <>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <video
                  src={resultUrl}
                  controls
                  playsInline
                  style={{ width: "100%", borderRadius: 8, background: "#000", marginTop: 8 }}
                />
                <button
                  onClick={() => { if (lastBlobRef.current) triggerDownload(lastBlobRef.current, lastExtRef.current) }}
                  style={{ ...btnSt(false), width: "100%", marginTop: 8 }}
                >
                  Descargar de nuevo
                </button>
              </>
            )}
          </div>
        </aside>
      </div>

      <style>{`
        @media (max-width: 860px) { .vwm-grid { grid-template-columns: minmax(0,1fr) !important } }
      `}</style>
    </div>
  )
}

// ── Style helpers ────────────────────────────────────────────────────────────

const rackLabel: React.CSSProperties = {
  font: "600 14px/1.2 Archivo, sans-serif",
  margin: "0 0 8px",
  color: "#B8C2D9",
}

function btnSt(disabled: boolean): React.CSSProperties {
  return {
    font: "600 15px Archivo, sans-serif",
    color: "#fff",
    background: "rgba(255,255,255,.08)",
    border: "1px solid rgba(255,255,255,.14)",
    borderRadius: 10,
    minHeight: 44,
    padding: "8px 12px",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.45 : 1,
  }
}

function segBtnSt(active: boolean): React.CSSProperties {
  return {
    font: "600 15px Archivo, sans-serif",
    color: active ? "#0B1631" : "#fff",
    background: active ? "#F2B632" : "rgba(255,255,255,.08)",
    border: `1px solid ${active ? "#F2B632" : "rgba(255,255,255,.14)"}`,
    borderRadius: 10,
    minHeight: 44,
    padding: "8px 12px",
    cursor: "pointer",
  }
}

function mainBtnSt(disabled: boolean): React.CSSProperties {
  return {
    font: "800 17px Archivo, sans-serif",
    color: "#0B1631",
    background: "#F2B632",
    border: "1px solid #F2B632",
    borderRadius: 10,
    minHeight: 52,
    padding: "8px 12px",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.45 : 1,
    width: "100%",
  }
}
