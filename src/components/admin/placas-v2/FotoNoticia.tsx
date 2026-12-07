"use client"
import { useRef, useEffect, useState, useCallback } from "react"

// ── Dimensions ───────────────────────────────────────────────────────────────
const CW = 1080, CH = 1350

// ── Layout constants ─────────────────────────────────────────────────────────
const BOX_MX = 48          // margin left/right for bottom box
const BOX_MB = 60          // margin from bottom
const BOX_PX = 40          // inner padding left/right
const BOX_PT = 32          // inner padding top
const BOX_PB = 44          // inner padding bottom
const BOX_R  = 20          // border radius
const BOX_W  = CW - BOX_MX * 2  // 984px

// ── State type ───────────────────────────────────────────────────────────────
type FNState = {
  foto: string | null
  fotoOffX: number
  fotoOffY: number
  fotoZoom: number
  titulo: string
  highlightMode: boolean
  highlighted: boolean[]  // per-word (index matches titulo.split)
}

function initState(): FNState {
  const titulo = "ESCRIBÍ EL TÍTULO DE LA NOTA"
  return {
    foto: null, fotoOffX: 0, fotoOffY: 0, fotoZoom: 1,
    titulo, highlightMode: false,
    highlighted: titulo.split(/\s+/).filter(Boolean).map(() => false),
  }
}

// ── Word wrap ────────────────────────────────────────────────────────────────
function wrapWords(ctx: CanvasRenderingContext2D, words: string[], maxW: number): string[][] {
  const lines: string[][] = []
  let line: string[] = []
  let lw = 0
  const sp = ctx.measureText(" ").width
  for (const w of words) {
    const ww = ctx.measureText(w).width
    if (!line.length) { line.push(w); lw = ww }
    else if (lw + sp + ww <= maxW) { line.push(w); lw += sp + ww }
    else { lines.push(line); line = [w]; lw = ww }
  }
  if (line.length) lines.push(line)
  return lines
}

function findLayout(ctx: CanvasRenderingContext2D, titulo: string, innerW: number) {
  const words = titulo.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return { fontSize: 100, lines: [] as string[][], words: [] as string[] }
  let fs = 130
  let lines: string[][] = []
  while (fs >= 36) {
    ctx.font = `400 ${fs}px "Bebas Neue", sans-serif`
    lines = wrapWords(ctx, words, innerW)
    if (lines.length <= 4) break
    fs -= 3
  }
  return { fontSize: fs, lines, words }
}

// ── Hit-box type ─────────────────────────────────────────────────────────────
type WordBox = { widx: number; x: number; y: number; w: number; h: number }
type BoxBounds = { x: number; y: number; w: number; h: number }

// ── Draw everything ───────────────────────────────────────────────────────────
function draw(
  ctx: CanvasRenderingContext2D,
  s: FNState,
  img: HTMLImageElement | null,
  wordBoxes: WordBox[],
): BoxBounds | null {
  wordBoxes.length = 0

  // 1 ── background
  ctx.fillStyle = "#1a2540"
  ctx.fillRect(0, 0, CW, CH)

  // 2 ── photo (cover + pan + zoom)
  if (img && s.foto) {
    const coverScale = Math.max(CW / img.naturalWidth, CH / img.naturalHeight)
    const ts = coverScale * s.fotoZoom
    const dw = img.naturalWidth  * ts
    const dh = img.naturalHeight * ts
    const dx = CW / 2 - dw / 2 + s.fotoOffX
    const dy = CH / 2 - dh / 2 + s.fotoOffY
    ctx.drawImage(img, dx, dy, dw, dh)
  }

  // 3 ── DUPLA logo top-left
  drawLogo(ctx)

  // 4 ── bottom box
  const innerW = BOX_W - BOX_PX * 2
  const { fontSize, lines } = findLayout(ctx, s.titulo, innerW)
  const lineH = fontSize * 1.18
  const textH = lines.length * lineH
  const boxH = BOX_PT + textH + BOX_PB
  const boxX = BOX_MX
  const boxY = CH - boxH - BOX_MB

  ctx.save()
  ctx.fillStyle = "rgba(11,22,49,0.86)"
  roundRect(ctx, boxX, boxY, BOX_W, boxH, BOX_R)
  ctx.fill()
  ctx.restore()

  if (!lines.length) return { x: boxX, y: boxY, w: BOX_W, h: boxH }

  // 5 ── title words
  ctx.font = `400 ${fontSize}px "Bebas Neue", sans-serif`
  ctx.textBaseline = "alphabetic"
  let globalIdx = 0
  for (let li = 0; li < lines.length; li++) {
    const lw = lines[li]
    const sp = ctx.measureText(" ").width
    let totalW = 0
    for (let wi = 0; wi < lw.length; wi++) {
      if (wi > 0) totalW += sp
      totalW += ctx.measureText(lw[wi]).width
    }
    const lineX = boxX + BOX_PX + (innerW - totalW) / 2
    const lineY = boxY + BOX_PT + (li + 1) * lineH - lineH * 0.14
    let cx = lineX
    for (let wi = 0; wi < lw.length; wi++) {
      if (wi > 0) cx += sp
      const word = lw[wi]
      const ww = ctx.measureText(word).width
      ctx.fillStyle = (s.highlighted[globalIdx] ?? false) ? "#F2B632" : "#FFFFFF"
      ctx.fillText(word, cx, lineY)
      wordBoxes.push({
        widx: globalIdx,
        x: cx - 4, y: lineY - fontSize * 0.84,
        w: ww + 8, h: fontSize * 1.0,
      })
      cx += ww
      globalIdx++
    }
  }

  return { x: boxX, y: boxY, w: BOX_W, h: boxH }
}

// ── DUPLA logo ────────────────────────────────────────────────────────────────
function drawLogo(ctx: CanvasRenderingContext2D) {
  const lx = 48, ly = 48
  ctx.font = '400 56px "Bebas Neue", sans-serif'
  const tw = ctx.measureText("DUPLA").width
  const ph = 24, pt = 12, pb = 6
  const bw = tw + ph * 2
  const bh = pt + 56 + pb   // ≈ 74px

  // skewed white box
  ctx.save()
  ctx.transform(1, 0, Math.tan(-8 * Math.PI / 180), 1, lx, ly)
  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(0, 0, bw, bh)
  ctx.fillStyle = "#0B1631"
  ctx.textBaseline = "top"
  ctx.fillText("DUPLA", ph, pt)
  ctx.restore()

  // 4-color stripe below (not skewed)
  const sy = ly + bh - 2
  const sw = 128, sh = 7
  const cols = ["#74ACDF", "#FFFFFF", "#009C3B", "#F2B632"]
  cols.forEach((c, i) => {
    ctx.fillStyle = c
    ctx.fillRect(lx + i * sw / 4, sy, sw / 4, sh)
  })
}

// ── Rounded rect path helper ─────────────────────────────────────────────────
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

// ── Component ────────────────────────────────────────────────────────────────
export default function FotoNoticiaPlaca() {
  const canvasRef   = useRef<HTMLCanvasElement>(null)
  const imgRef      = useRef<HTMLImageElement | null>(null)
  const wordBoxes   = useRef<WordBox[]>([])
  const boxBounds   = useRef<BoxBounds | null>(null)
  const stateRef    = useRef<FNState>(initState())

  const [state, _setState] = useState<FNState>(initState)
  const [fontReady, setFontReady] = useState(false)

  // keep ref always current
  stateRef.current = state

  const setState = useCallback((updater: FNState | ((prev: FNState) => FNState)) => {
    _setState(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      stateRef.current = next
      return next
    })
  }, [])

  const patch = useCallback((p: Partial<FNState>) => {
    setState(prev => ({ ...prev, ...p }))
  }, [setState])

  // ── Font loading ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!document.getElementById("fn-font")) {
      const link = document.createElement("link")
      link.id = "fn-font"
      link.rel = "stylesheet"
      link.href = "https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap"
      document.head.appendChild(link)
    }
    document.fonts.ready.then(() =>
      document.fonts.load('400 56px "Bebas Neue"').then(() => setFontReady(true))
    )
  }, [])

  // ── Redraw on state/font change ─────────────────────────────────────────
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext("2d")!
    const bounds = draw(ctx, state, imgRef.current, wordBoxes.current)
    boxBounds.current = bounds
  }, [state, fontReady])

  // ── When titulo changes: resize highlighted array ────────────────────────
  const prevTituloRef = useRef(state.titulo)
  useEffect(() => {
    if (state.titulo === prevTituloRef.current) return
    prevTituloRef.current = state.titulo
    setState(prev => {
      const words = prev.titulo.trim().split(/\s+/).filter(Boolean)
      const hl = words.map((_, i) => prev.highlighted[i] ?? false)
      return { ...prev, highlighted: hl }
    })
  }, [state.titulo, setState])

  // ── Load photo ───────────────────────────────────────────────────────────
  function loadFoto(file: File) {
    if (!file.type.startsWith("image/")) return
    const reader = new FileReader()
    reader.onload = e => {
      const src = e.target!.result as string
      const img = new Image()
      img.onload = () => {
        imgRef.current = img
        patch({ foto: src, fotoOffX: 0, fotoOffY: 0, fotoZoom: 1 })
      }
      img.src = src
    }
    reader.readAsDataURL(file)
  }

  // ── Pointer events ───────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current!
    const pts = new Map<number, { x: number; y: number }>()
    let photoDrag: { baseX: number; baseY: number; ptrX: number; ptrY: number } | null = null
    let photoPinch: { dist: number; zoom: number } | null = null
    let tapStart: { x: number; y: number } | null = null

    function toC(e: PointerEvent) {
      const r = canvas.getBoundingClientRect()
      return { x: (e.clientX - r.left) * CW / r.width, y: (e.clientY - r.top) * CH / r.height }
    }

    function inBox(cx: number, cy: number) {
      const b = boxBounds.current
      return b !== null && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h
    }

    function onDown(e: PointerEvent) {
      e.preventDefault()
      canvas.setPointerCapture(e.pointerId)
      const p = toC(e)
      pts.set(e.pointerId, p)

      if (pts.size === 2) {
        const [a, b] = [...pts.values()]
        photoPinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: stateRef.current.fotoZoom }
        photoDrag = null; tapStart = null
        return
      }

      const s = stateRef.current
      if (s.highlightMode && inBox(p.x, p.y)) {
        tapStart = { x: p.x, y: p.y }
      } else {
        photoDrag = { baseX: s.fotoOffX, baseY: s.fotoOffY, ptrX: p.x, ptrY: p.y }
        canvas.style.cursor = "grabbing"
      }
    }

    function onMove(e: PointerEvent) {
      if (!pts.has(e.pointerId)) return
      const p = toC(e)
      pts.set(e.pointerId, p)

      if (photoPinch && pts.size === 2) {
        const [a, b] = [...pts.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        const z = Math.min(5, Math.max(1, photoPinch.zoom * dist / photoPinch.dist))
        _setState(prev => ({ ...prev, fotoZoom: z }))
        return
      }

      if (tapStart) {
        if (Math.abs(p.x - tapStart.x) > 12 || Math.abs(p.y - tapStart.y) > 12) {
          // Turned into drag
          tapStart = null
          const s = stateRef.current
          photoDrag = { baseX: s.fotoOffX, baseY: s.fotoOffY, ptrX: p.x, ptrY: p.y }
          canvas.style.cursor = "grabbing"
        }
        return
      }

      if (photoDrag) {
        const dx = p.x - photoDrag.ptrX
        const dy = p.y - photoDrag.ptrY
        _setState(prev => ({ ...prev, fotoOffX: photoDrag!.baseX + dx, fotoOffY: photoDrag!.baseY + dy }))
      }
    }

    function onUp(e: PointerEvent) {
      const p = toC(e)

      if (tapStart) {
        // Check word hit
        const hit = wordBoxes.current.find(b =>
          p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
        )
        if (hit !== undefined) {
          _setState(prev => {
            const hl = [...prev.highlighted]
            hl[hit.widx] = !hl[hit.widx]
            return { ...prev, highlighted: hl }
          })
        }
      }

      pts.delete(e.pointerId)
      if (pts.size < 2) photoPinch = null
      if (!pts.size) {
        photoDrag = null; tapStart = null
        canvas.style.cursor = "grab"
      }
    }

    function onWheel(e: WheelEvent) {
      e.preventDefault()
      _setState(prev => ({ ...prev, fotoZoom: Math.min(5, Math.max(1, prev.fotoZoom * (e.deltaY < 0 ? 1.08 : 0.93))) }))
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

  // ── Export ───────────────────────────────────────────────────────────────
  function handleExport() {
    const off = document.createElement("canvas")
    off.width = CW; off.height = CH
    const ctx = off.getContext("2d")!
    draw(ctx, stateRef.current, imgRef.current, [])
    const a = document.createElement("a")
    a.href = off.toDataURL("image/png")
    a.download = "dupla-foto-noticia.png"
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  // ── Toggle word highlight (from chips) ───────────────────────────────────
  function toggleWord(i: number) {
    _setState(prev => {
      const hl = [...prev.highlighted]
      hl[i] = !hl[i]
      return { ...prev, highlighted: hl }
    })
  }

  const words = state.titulo.trim().split(/\s+/).filter(Boolean)

  return (
    <div className="min-h-screen bg-gray-50 flex flex-wrap gap-4 p-4 items-start">
      {/* ── Canvas ─────────────────────────────────────────────────────── */}
      <div className="flex-shrink-0">
        <p className="hidden md:block text-xs text-gray-400 mb-1">
          {CW}×{CH}px — vista previa
        </p>
        <canvas
          ref={canvasRef}
          width={CW}
          height={CH}
          style={{
            display: "block",
            width: "min(440px, calc(100vw - 32px))",
            height: "auto",
            borderRadius: 8,
            boxShadow: "0 2px 12px rgba(0,0,0,.2)",
            touchAction: "none",
            cursor: state.highlightMode ? "default" : "grab",
          }}
          aria-label="Vista previa de la placa"
        />
      </div>

      {/* ── Controls ───────────────────────────────────────────────────── */}
      <div className="flex-1 min-w-[260px] max-w-sm flex flex-col gap-4">
        {/* Photo */}
        <div>
          <span className={labelCls}>Foto</span>
          <label className="block relative overflow-hidden cursor-pointer">
            <span className={uploadCls}>
              {state.foto ? "Cambiar foto" : "Subir foto"}
            </span>
            <input
              type="file" accept="image/*"
              className="absolute inset-0 opacity-0 cursor-pointer"
              onChange={e => { const f = e.target.files?.[0]; if (f) loadFoto(f) }}
            />
          </label>
          {state.foto && (
            <p className="text-xs text-gray-400 mt-1">
              Arrastrá para encuadrar · Pellizco o scroll para hacer zoom
            </p>
          )}
        </div>

        {/* Title */}
        <div>
          <label className={labelCls}>Título</label>
          <textarea
            value={state.titulo}
            onChange={e => patch({ titulo: e.target.value.toUpperCase() })}
            rows={3}
            placeholder="TÍTULO DE LA NOTA"
            className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#0B1631] resize-none"
          />
          <p className="text-xs text-gray-400 mt-1">
            El tamaño se ajusta solo para 2–4 líneas.
          </p>
        </div>

        {/* Highlight toggle */}
        <div className="flex items-center justify-between bg-gray-100 rounded-xl px-4 py-3">
          <div>
            <p className="text-sm font-semibold m-0">Destacar palabras</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {state.highlightMode
                ? "Tocá las palabras en la vista previa"
                : "Activa para marcar palabras en amarillo"}
            </p>
          </div>
          <button
            onClick={() => patch({ highlightMode: !state.highlightMode })}
            aria-pressed={state.highlightMode}
            style={{
              width: 44, height: 24, borderRadius: 12, border: "none",
              background: state.highlightMode ? "#F2B632" : "#d1d5db",
              position: "relative", flexShrink: 0, cursor: "pointer",
              transition: "background .2s",
            }}
          >
            <span style={{
              position: "absolute", top: 2,
              left: state.highlightMode ? 22 : 2,
              width: 20, height: 20, borderRadius: 10,
              background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.3)",
              transition: "left .2s",
            }} />
          </button>
        </div>

        {/* Word chips */}
        {state.highlightMode && words.length > 0 && (
          <div>
            <span className={labelCls}>Palabras</span>
            <div className="flex flex-wrap gap-2 mt-1">
              {words.map((w, i) => (
                <button
                  key={i}
                  onClick={() => toggleWord(i)}
                  className="px-3 py-1 rounded-full text-sm font-semibold transition-colors"
                  style={{
                    fontFamily: '"Bebas Neue", sans-serif',
                    letterSpacing: 1,
                    background: state.highlighted[i] ? "#F2B632" : "#0B1631",
                    color: state.highlighted[i] ? "#0B1631" : "#fff",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  {w}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-2">
              También podés tocar las palabras directamente en la vista previa.
            </p>
          </div>
        )}

        {/* Export */}
        <button
          onClick={handleExport}
          className="w-full py-3 bg-[#F2B632] text-[#0B1631] font-extrabold text-base rounded-xl hover:bg-yellow-400 transition-colors"
        >
          Descargar PNG
        </button>
      </div>

      {/* Mobile sticky download */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 p-3 bg-white border-t shadow-lg z-30">
        <button
          onClick={handleExport}
          className="w-full py-3 bg-[#F2B632] text-[#0B1631] font-extrabold text-base rounded-xl hover:bg-yellow-400 transition-colors"
        >
          Descargar PNG
        </button>
      </div>
    </div>
  )
}

// ── Style helpers ─────────────────────────────────────────────────────────────
const labelCls = "block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1"
const uploadCls = "block text-center px-4 py-2.5 bg-[#0B1631] text-white text-sm font-semibold rounded-lg hover:bg-gray-800 transition-colors"
