// 3D 模型：棋子、記號的幾何形狀與材質。照遊戲的美術風格：平塗的顏色（卡通材質，三階明暗）＋墨黑外框（往外推一圈的背面），
// 不用寫實的反光；顏色跟 2D 同一組（米白、墨黑、朱紅、鈷藍、亮黃）。
// 每顆棋子都以「半徑 1、底部在 y=0」的大小做，放到棋盤上時再整顆縮放。
import * as THREE from 'three'
import type { Look } from './types'
import { cssColor } from './useScene'

/** 卡通材質的明暗：三階（暗面不會太黑，保持平面設計的感覺） */
let gradient: THREE.DataTexture | null = null
function toonGradient() {
  if (gradient) return gradient
  const v = new Uint8Array([120, 190, 255])
  gradient = new THREE.DataTexture(v, v.length, 1, THREE.RedFormat)
  gradient.minFilter = THREE.NearestFilter
  gradient.magFilter = THREE.NearestFilter
  gradient.needsUpdate = true
  return gradient
}

const colorOf = (c: string) => new THREE.Color().setStyle(toHex(cssColor(c)), THREE.SRGBColorSpace)
/** rgb(…) 新寫法 three.js 看不懂：換成 #rrggbb */
function toHex(c: string) {
  const m = c.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/)
  if (!m) return c
  return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
}

const mats = new Map<string, THREE.Material>()
/** 平塗卡通材質（同顏色共用） */
export function toon(c: string): THREE.MeshToonMaterial {
  const key = `t${c}`
  let m = mats.get(key) as THREE.MeshToonMaterial | undefined
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: colorOf(c), gradientMap: toonGradient() })
    mats.set(key, m)
  }
  return m
}
/** 外框：把模型沿著法線往外推一點、只畫背面＝一圈墨黑的框（跟 2D 的黑框一樣） */
export function outlineMat(c = 'var(--color-ink)', width = 0.07): THREE.MeshBasicMaterial {
  const key = `o${c}${width}`
  let m = mats.get(key) as THREE.MeshBasicMaterial | undefined
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: colorOf(c), side: THREE.BackSide })
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position) + normal * ${width.toFixed(3)};`)
    }
    m.customProgramCacheKey = () => key
    mats.set(key, m)
  }
  return m
}

/** 一個有外框的實心零件 */
function solid(geo: THREE.BufferGeometry, color: string, line = 'var(--color-ink)', width = 0.07) {
  const g = new THREE.Group()
  const body = new THREE.Mesh(geo, toon(color))
  body.castShadow = true
  body.receiveShadow = true
  const hull = new THREE.Mesh(geo, outlineMat(line, width))
  g.add(hull, body)
  return g
}

// ── 幾何形狀（共用） ──
const geos = new Map<string, THREE.BufferGeometry>()
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key)
  if (!g) {
    g = make()
    geos.set(key, g)
  }
  return g
}
const lathe = (pts: [number, number][], seg = 40) => {
  const g = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  )
  g.computeVertexNormals()
  return g
}

// ── 頂面的圖（字、一圈線、皇冠、星）畫在圓形／方形的貼圖上 ──
const tex = new Map<string, THREE.CanvasTexture>()
const FONT = `"Noto Sans TC", "Noto Sans TC Full", sans-serif`
function faceTexture(key: string, draw: (c: CanvasRenderingContext2D, n: number) => void, n = 256) {
  let t = tex.get(key)
  if (!t) {
    const cv = document.createElement('canvas')
    cv.width = cv.height = n
    const c = cv.getContext('2d')!
    draw(c, n)
    t = new THREE.CanvasTexture(cv)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    tex.set(key, t)
  }
  return t
}
function crownPath(c: CanvasRenderingContext2D, n: number) {
  const s = n / 40
  c.beginPath()
  c.moveTo(12.5 * s, 24 * s)
  c.lineTo(13.5 * s, 15.5 * s)
  c.lineTo(17 * s, 19.5 * s)
  c.lineTo(20 * s, 13.5 * s)
  c.lineTo(23 * s, 19.5 * s)
  c.lineTo(26.5 * s, 15.5 * s)
  c.lineTo(27.5 * s, 24 * s)
  c.closePath()
}

/** 圓餅頂面：底色＋一圈線＋字／皇冠／虛線圈 */
function discFace(l: Extract<Look, { k: 'disc' }>) {
  const key = `d|${l.top}|${l.ring}|${l.text}|${l.textColor}|${l.crown}|${l.dash}`
  return faceTexture(key, (c, n) => {
    const m = n / 2
    c.fillStyle = cssColor(l.top)
    c.beginPath()
    c.arc(m, m, m, 0, Math.PI * 2)
    c.fill()
    if (l.ring) {
      c.strokeStyle = cssColor(l.ring)
      c.lineWidth = n * 0.035
      c.beginPath()
      c.arc(m, m, m * 0.74, 0, Math.PI * 2)
      c.stroke()
    }
    if (l.dash) {
      c.strokeStyle = cssColor(l.dash)
      c.globalAlpha = 0.75
      c.lineWidth = n * 0.035
      c.beginPath()
      c.arc(m, m, m * 0.7, 0, Math.PI * 2)
      c.stroke()
      c.globalAlpha = 1
    }
    if (l.crown) {
      crownPath(c, n)
      c.fillStyle = cssColor('var(--color-yellow)')
      c.strokeStyle = cssColor('var(--color-ink)')
      c.lineWidth = n * 0.03
      c.lineJoin = 'round'
      c.fill()
      c.stroke()
    }
    if (l.text) {
      c.fillStyle = cssColor(l.textColor ?? 'var(--color-ink)')
      c.font = `900 ${n * 0.5}px ${FONT}`
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(l.text, m, m + n * 0.03)
    }
  })
}

/** 頂面貼圖用的平面（圓或方） */
function cap(texture: THREE.Texture, y: number, shape: 'circle' | { w: number; d: number }) {
  const g = shape === 'circle' ? geo('capc', () => new THREE.CircleGeometry(1, 48)) : new THREE.PlaneGeometry(shape.w, shape.d)
  const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ map: texture, gradientMap: toonGradient(), transparent: shape === 'circle' }))
  m.rotation.x = -Math.PI / 2
  m.position.y = y
  m.receiveShadow = true
  return m
}

// ── 將棋的駒：五角形（尖端朝前）、有點厚度的木片，頂面寫字 ──
const KOMA: [number, number][] = [[0, 1], [0.7, 0.62], [0.86, -0.95], [-0.86, -0.95], [-0.7, 0.62]]
const KOMA_H = 0.36
function komaShape(k = 1) {
  const sh = new THREE.Shape()
  KOMA.forEach(([x, y], i) => (i ? sh.lineTo(x * k, y * k) : sh.moveTo(x * k, y * k)))
  sh.closePath()
  return sh
}
function komaBody() {
  return geo('koma', () => {
    const g = new THREE.ExtrudeGeometry(komaShape(0.94), { depth: KOMA_H - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2, steps: 1 })
    g.rotateX(-Math.PI / 2)
    g.translate(0, 0.04, 0)
    g.computeVertexNormals()
    return g
  })
}
function komaCap(l: Extract<Look, { k: 'koma' }>) {
  const g = geo('komacap', () => {
    const sg = new THREE.ShapeGeometry(komaShape(0.97))
    const pos = sg.attributes.position
    const uv = sg.attributes.uv
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 1) / 2, (pos.getY(i) + 1) / 2)
    sg.rotateX(-Math.PI / 2)
    return sg
  })
  const t = faceTexture(`koma|${l.text}|${l.color}`, (c, n) => {
    c.fillStyle = cssColor('#f1d49a')
    c.fillRect(0, 0, n, n)
    c.fillStyle = cssColor(l.color)
    c.font = `900 ${n * (l.text.length > 1 ? 0.34 : 0.56)}px ${FONT}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (l.text.length > 1) {
      c.fillText(l.text[0], n / 2, n * 0.42)
      c.fillText(l.text[1], n / 2, n * 0.74)
    } else c.fillText(l.text, n / 2, n * 0.56)
  })
  const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ map: t, gradientMap: toonGradient() }))
  m.position.y = KOMA_H + 0.012
  m.receiveShadow = true
  return m
}

// ── 西洋棋：照 Staunton 標準棋子（比賽用的那種）的剪影車出來 ──
// 高度照標準比例（以國王為準）：后 0.88、象 0.82、馬 0.78、車 0.65、兵 0.5；每顆都是底座（圓邊＋一圈珠）→ 內凹的身體 → 領圈 → 頭。
/** 一段平滑的曲線（Catmull-Rom 通過每個點），取 n 個點 */
function curve(pts: [number, number][], n = 10): [number, number][] {
  const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)))
  return c.getPoints(n).map((v) => [Math.max(0, v.x), v.y] as [number, number])
}
/** 圓弧（圓心 cx, cy、半徑 r，從角度 a0 到 a1，度） */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 10): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    out.push([Math.max(0, cx + Math.cos(a) * r), cy + Math.sin(a) * r])
  }
  return out
}
/** 底座：底下圓邊、一圈珠、往上收進身體（k＝底座大小） */
const staunBase = (k = 1): [number, number][] => [
  [0, 0],
  [0.9 * k, 0],
  ...arc(0.9 * k, 0.07, 0.07, -90, 90, 6),
  [0.88 * k, 0.15],
  ...arc(0.84 * k, 0.2, 0.06, -60, 80, 6),
  [0.74 * k, 0.27],
]
/** 領圈：身體上一片圓盤（y 高度、r 半徑） */
const collar = (y: number, r: number, neck: number): [number, number][] => [
  [neck, y - 0.04],
  [r, y - 0.02],
  ...arc(r, y + 0.03, 0.04, -90, 90, 4),
  [neck + 0.04, y + 0.1],
]
const CHESS: Record<string, () => [number, number][]> = {
  P: () => [
    ...staunBase(0.82),
    ...curve([[0.58, 0.32], [0.42, 0.45], [0.3, 0.62], [0.26, 0.72]], 8),
    ...collar(0.76, 0.46, 0.24),
    [0.2, 0.9],
    ...arc(0, 1.1, 0.29, -45, 90, 12),
  ],
  R: () => [
    ...staunBase(0.94),
    ...curve([[0.66, 0.32], [0.56, 0.5], [0.48, 0.8], [0.47, 1.1], [0.5, 1.2]], 10),
    ...collar(1.24, 0.6, 0.48),
    ...curve([[0.52, 1.34], [0.58, 1.46], [0.63, 1.6]], 4),
    [0.64, 1.66],
    [0.46, 1.66],
    [0.44, 1.56],
    [0, 1.56],
  ],
  B: () => [
    ...staunBase(0.88),
    ...curve([[0.62, 0.32], [0.44, 0.5], [0.3, 0.85], [0.24, 1.12]], 10),
    ...collar(1.16, 0.5, 0.22),
    ...collar(1.3, 0.38, 0.22),
    ...curve([[0.24, 1.42], [0.36, 1.52], [0.42, 1.64], [0.38, 1.8], [0.24, 1.94], [0.1, 2.0]], 14),
    [0.06, 2.0],
    ...arc(0, 2.07, 0.085, -50, 90, 6),
  ],
  Q: () => [
    ...staunBase(0.98),
    ...curve([[0.66, 0.32], [0.46, 0.52], [0.3, 0.95], [0.25, 1.32]], 12),
    ...collar(1.36, 0.54, 0.24),
    ...collar(1.5, 0.42, 0.24),
    ...curve([[0.26, 1.62], [0.3, 1.78], [0.42, 1.94], [0.54, 2.06]], 8),
    [0.5, 2.1],
    ...curve([[0.42, 2.06], [0.3, 2.14], [0.12, 2.18]], 5),
    [0.06, 2.18],
    ...arc(0, 2.27, 0.11, -55, 90, 8),
  ],
  K: () => [
    ...staunBase(1),
    ...curve([[0.68, 0.32], [0.48, 0.55], [0.32, 1.0], [0.27, 1.42]], 12),
    ...collar(1.46, 0.56, 0.26),
    ...collar(1.6, 0.44, 0.26),
    ...curve([[0.28, 1.72], [0.34, 1.9], [0.46, 2.08], [0.5, 2.16]], 8),
    [0.44, 2.22],
    ...curve([[0.36, 2.24], [0.22, 2.32], [0.1, 2.34]], 4),
    [0, 2.35],
  ],
  N: () => [...staunBase(0.92), ...curve([[0.64, 0.32], [0.56, 0.42], [0.58, 0.5]], 4), ...collar(0.54, 0.66, 0.56), [0, 0.64]],
}
/** 馬頭的剪影（往 +x 是馬嘴）：彎彎的脖子、額頭、耳朵、馬嘴，邊緣倒圓角 */
function knightHead() {
  const s = new THREE.Shape()
  s.moveTo(-0.5, 0.6)
  s.lineTo(0.46, 0.6)
  // 胸口往上收到喉嚨
  s.quadraticCurveTo(0.5, 0.86, 0.22, 1.1)
  // 下巴、馬嘴
  s.quadraticCurveTo(0.42, 1.12, 0.6, 1.2)
  s.quadraticCurveTo(0.72, 1.28, 0.66, 1.42)
  // 鼻樑、額頭
  s.quadraticCurveTo(0.42, 1.72, 0.18, 1.9)
  // 耳朵
  s.lineTo(0.12, 2.12)
  s.lineTo(-0.04, 1.96)
  // 後腦、鬃毛那一側的脖子往下彎
  s.quadraticCurveTo(-0.42, 1.86, -0.5, 1.4)
  s.quadraticCurveTo(-0.6, 0.96, -0.5, 0.6)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4, curveSegments: 10 })
  g.translate(0, 0, -0.18)
  g.computeVertexNormals()
  return g
}
/** 馬的鬃毛：脖子後面一道凸起的脊 */
function knightMane() {
  const s = new THREE.Shape()
  s.moveTo(-0.08, 1.96)
  s.quadraticCurveTo(-0.5, 1.9, -0.6, 1.36)
  s.quadraticCurveTo(-0.68, 0.96, -0.58, 0.66)
  s.lineTo(-0.48, 0.66)
  s.quadraticCurveTo(-0.56, 0.98, -0.48, 1.36)
  s.quadraticCurveTo(-0.4, 1.8, -0.04, 1.88)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2, curveSegments: 8 })
  g.translate(0, 0, -0.08)
  g.computeVertexNormals()
  return g
}
function chessPiece(l: Extract<Look, { k: 'chess' }>) {
  const body = l.light ? 'var(--color-card)' : 'var(--color-ink)'
  const line = l.light ? 'var(--color-ink)' : 'var(--color-card)'
  const g = new THREE.Group()
  g.add(solid(geo(`cs${l.kind}`, () => lathe(CHESS[l.kind](), 48)), body, line, 0.05))
  const ball = (r: number, x: number, y: number, z = 0) => {
    const b = solid(geo(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14)), body, line, 0.04)
    b.position.set(x, y, z)
    g.add(b)
    return b
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z = 0, ry = 0) => {
    const b = solid(geo(`b${w}${h}${d}`, () => new THREE.BoxGeometry(w, h, d)), body, line, 0.04)
    b.position.set(x, y, z)
    b.rotation.y = ry
    g.add(b)
    return b
  }
  if (l.kind === 'R') {
    // 城垛：一圈 6 個凸起，中間留缺口
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6
      box(0.2, 0.18, 0.3, Math.cos(a) * 0.55, 1.75, Math.sin(a) * 0.55, -a)
    }
  }
  if (l.kind === 'B') {
    // 主教帽上斜斜的一道切口（墨黑／米白，跟棋子顏色相反）
    const cut = new THREE.Mesh(geo('bcut', () => new THREE.BoxGeometry(0.05, 0.5, 0.92)), toon(line))
    cut.position.set(0.1, 1.74, 0)
    cut.rotation.z = -0.62
    cut.scale.set(1, 1, 0.92)
    g.add(cut)
  }
  if (l.kind === 'Q') {
    // 后冠：一圈小圓珠
    for (let i = 0; i < 10; i++) ball(0.075, Math.cos((i * Math.PI) / 5) * 0.5, 2.1, Math.sin((i * Math.PI) / 5) * 0.5)
  }
  if (l.kind === 'K') {
    // 十字架
    box(0.14, 0.44, 0.12, 0, 2.55)
    box(0.36, 0.13, 0.12, 0, 2.58)
  }
  if (l.kind === 'N') {
    const head = new THREE.Group()
    head.add(solid(geo('nh2', knightHead), body, line, 0.04))
    head.add(solid(geo('nm', knightMane), body, line, 0.035))
    // 眼睛、鼻孔（跟棋子顏色相反）
    for (const z of [-0.29, 0.29]) {
      const eye = new THREE.Mesh(geo('neye', () => new THREE.SphereGeometry(0.06, 10, 8)), toon(line))
      eye.position.set(0.2, 1.62, z)
      head.add(eye)
      const nose = new THREE.Mesh(geo('nnose', () => new THREE.SphereGeometry(0.04, 8, 6)), toon(line))
      nose.position.set(0.6, 1.34, z * 0.8)
      head.add(nose)
    }
    // 馬嘴朝前（face 1＝畫面上方＝-z）
    head.rotation.y = l.face === 1 ? Math.PI / 2 : -Math.PI / 2
    g.add(head)
  }
  return g
}

/** 亮面的小反光（左上方一點白，圓的東西看起來才是圓的、不是一張圓紙） */
function shine(r: number, x: number, y: number, z: number) {
  const m = new THREE.Mesh(
    geo(`shine${r}`, () => new THREE.SphereGeometry(r, 12, 8).scale(1, 0.7, 1)),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }),
  )
  m.position.set(x, y, z)
  return m
}
/** 西洋跳棋的一顆：邊緣一圈直刻紋（照角度讓半徑一凹一凸），頂面外圈凸起、中間一圈凹槽 */
function checkerDisc(h: number) {
  return geo(`checker${h}`, () => {
    const g = lathe(
      [
        [0, 0],
        [0.94, 0],
        [1, 0.05],
        [1, h - 0.06],
        [0.96, h],
        [0.84, h],
        [0.8, h - 0.06],
        [0.64, h - 0.06],
        [0.6, h - 0.02],
        [0.56, h - 0.06],
        [0, h - 0.06],
      ],
      72,
    )
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const r = Math.hypot(x, z)
      if (r > 0.97 && y > 0.04 && y < h - 0.05) {
        const a = Math.atan2(z, x)
        const k = 1 - 0.045 * (0.5 + 0.5 * Math.cos(a * 30))
        pos.setX(i, x * k)
        pos.setZ(i, z * k)
      }
    }
    g.computeVertexNormals()
    return g
  })
}
/** 立體的小皇冠（王） */
function crown() {
  return geo('crown', () => {
    const pts: [number, number][] = []
    // 一圈五個尖角的冠：照角度讓上緣高低起伏
    const g = new THREE.CylinderGeometry(0.5, 0.56, 0.5, 40, 4, true)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      if (y > 0.2) {
        const a = Math.atan2(pos.getZ(i), pos.getX(i))
        pos.setY(i, 0.12 + 0.22 * (0.5 + 0.5 * Math.cos(a * 5)) + 0.04)
      }
    }
    g.translate(0, 0.25, 0)
    g.computeVertexNormals()
    void pts
    return g
  })
}

/** 做一顆棋子（半徑 1、底在 y=0）；回傳的 group 有 userData.height（頂端多高，記號、浮起來用） */
export function makePiece(l: Look): THREE.Group {
  const g = new THREE.Group()
  let height = 1
  switch (l.k) {
    case 'stone': {
      // 兩面微凸的棋石
      const s = solid(
        geo('stone', () => {
          const sg = new THREE.SphereGeometry(1, 40, 20)
          sg.scale(1, 0.42, 1)
          sg.translate(0, 0.42, 0)
          return sg
        }),
        l.black ? 'var(--color-ink)' : 'var(--color-card)',
        'var(--color-ink)',
        0.06,
      )
      if (l.black) (s.children[1] as THREE.Mesh).material = toon('#2a2724')
      g.add(s)
      height = 0.84
      break
    }
    case 'flip': {
      // 黑白棋：上半一個顏色、下半另一個顏色的薄圓餅（翻面時整顆翻過來）
      const half = (c: string, y: number) => {
        const m = solid(geo('half', () => lathe([[0, 0], [0.96, 0], [1, 0.04], [1, 0.15], [0, 0.15]])), c, 'var(--color-ink)', 0.05)
        m.position.y = y
        return m
      }
      const inner = new THREE.Group()
      const top = half(l.black ? '#2a2724' : 'var(--color-card)', 0)
      const bottom = half(l.black ? 'var(--color-card)' : '#2a2724', 0)
      bottom.rotation.x = Math.PI
      bottom.position.y = 0
      top.position.y = 0
      inner.add(top, bottom)
      inner.position.y = 0.15
      inner.name = 'flipper'
      g.add(inner)
      height = 0.32
      break
    }
    case 'disc': {
      const h = l.h ?? 0.42
      const n = l.stack ?? 1
      for (let i = 0; i < n; i++) {
        const d = solid(
          geo(`disc${h}`, () =>
            lathe([
              [0, 0],
              [0.92, 0],
              [1, 0.07],
              [1, h - 0.07],
              [0.92, h],
              [0, h],
            ]),
          ),
          l.side,
          'var(--color-ink)',
          0.06,
        )
        d.position.y = i * h
        g.add(d)
      }
      g.add(cap(discFace(l), n * h + 0.075, 'circle'))
      ;(g.children[g.children.length - 1] as THREE.Mesh).scale.setScalar(0.93)
      height = n * h
      break
    }
    case 'chess': {
      g.add(chessPiece(l))
      height = { K: 2.77, Q: 2.38, B: 2.15, R: 1.84, N: 2.14, P: 1.39 }[l.kind]
      break
    }
    case 'koma': {
      const inner = new THREE.Group()
      inner.add(solid(komaBody(), '#e2b86f', 'var(--color-ink)', 0.05), komaCap(l))
      inner.scale.setScalar(l.size ?? 1)
      if (l.face === -1) inner.rotation.y = Math.PI
      g.add(inner)
      height = KOMA_H * (l.size ?? 1)
      break
    }
    case 'ball': {
      const b = solid(geo('ball', () => new THREE.SphereGeometry(1, 32, 20)), l.color, 'var(--color-ink)', 0.06)
      b.position.y = 1
      g.add(b, shine(0.26, -0.38, 1.55, -0.38))
      height = 2
      break
    }
    case 'checker': {
      const h = 0.34
      const n = l.king ? 2 : 1
      for (let i = 0; i < n; i++) {
        const d = solid(checkerDisc(h), l.color, 'var(--color-ink)', 0.05)
        ;(d.children[1] as THREE.Mesh).material = toon(l.color)
        d.position.y = i * h
        g.add(d)
      }
      height = n * h
      if (l.king) {
        const c = new THREE.Group()
        const body = new THREE.Mesh(crown(), toon('var(--color-yellow)'))
        ;(body.material as THREE.Material).side = THREE.DoubleSide
        const hull = new THREE.Mesh(crown(), outlineMat('var(--color-ink)', 0.04))
        c.add(hull, body)
        c.position.y = height - 0.06
        g.add(c)
        height += 0.5
      }
      break
    }
    case 'starpeg': {
      // 圓錐身體（底下一圈裙邊）＋脖子＋圓球頭
      g.add(
        solid(
          geo('starbody', () =>
            lathe([
              [0, 0],
              [0.86, 0],
              [0.9, 0.08],
              [0.78, 0.18],
              [0.42, 0.95],
              [0.3, 1.18],
              [0.36, 1.26],
              [0, 1.26],
            ]),
          ),
          l.color,
          'var(--color-ink)',
          0.06,
        ),
      )
      const head = solid(geo('starhead', () => new THREE.SphereGeometry(0.46, 28, 18)), l.color, 'var(--color-ink)', 0.06)
      head.position.y = 1.6
      g.add(head, shine(0.13, -0.16, 1.82, -0.16))
      height = 2.06
      break
    }
    case 'peg': {
      // 插在孔裡的木頭棋釘：細脖子露一點，上面一顆圓圓的蘑菇頭
      g.add(
        solid(
          geo('pegbody', () =>
            lathe([
              [0, 0],
              [0.42, 0],
              [0.42, 0.38],
              [0.62, 0.48],
              [0.92, 0.66],
              [1, 0.86],
              [0.94, 1.08],
              [0.72, 1.3],
              [0.4, 1.42],
              [0, 1.45],
            ]),
          ),
          l.color,
          'var(--color-ink)',
          0.06,
        ),
        shine(0.18, -0.3, 1.3, -0.3),
      )
      height = 1.45
      break
    }
    case 'pawn': {
      const body = solid(
        geo('pawnb', () =>
          lathe([
            [0, 0],
            [1, 0],
            [1, 0.22],
            [0.7, 0.34],
            [0.5, 1.4],
            [0.66, 1.52],
            [0, 1.52],
          ]),
        ),
        l.color,
      )
      const head = solid(geo('pawnh', () => new THREE.SphereGeometry(0.55, 28, 18)), l.color)
      head.position.y = 1.9
      g.add(body, head)
      height = 2.45
      break
    }
    case 'post': {
      g.add(solid(geo('post', () => lathe([[0, 0], [1, 0], [1, 1.5], [0.7, 1.75], [0, 1.75]], 20)), 'var(--color-ink)', 'var(--color-ink)', 0.04))
      height = 1.75
      break
    }
  }
  g.userData.height = height
  return g
}

/** 棋子的樣子換成文字（比對有沒有換一顆用） */
export const lookKey = (l: Look) => JSON.stringify(l)

/** 立在棋盤上的長條（牆、線） */
export function makeBar(color: string) {
  return solid(geo('bar', () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), color, 'var(--color-ink)', 0.035)
}

/** 貼在棋盤上的記號 */
/** 上一步的記號：一個倒過來的朱紅四角錐（像地圖上的定位點），墨黑外框；半徑 1、尖端在 y=0 */
export function makeBeacon(): THREE.Group {
  const g = new THREE.Group()
  const cone = geo('beacon', () => new THREE.ConeGeometry(0.62, 1.15, 4).rotateX(Math.PI).rotateY(Math.PI / 4).translate(0, 0.575, 0))
  const body = new THREE.Mesh(cone, toon('var(--color-red)'))
  body.castShadow = true
  g.add(new THREE.Mesh(cone, outlineMat('var(--color-ink)', 0.09)), body)
  return g
}
export function markGeo(kind: string): THREE.BufferGeometry {
  switch (kind) {
    case 'ring':
      return geo('mring', () => new THREE.RingGeometry(0.8, 1, 48))
    case 'arrow':
      // 往 +x 指的箭頭（長 2、寬 1.5）：三角形頭＋粗短的尾巴
      return geo('marrow', () => {
        const a = new THREE.Shape()
        const pts: [number, number][] = [[1, 0], [0.05, 0.78], [0.05, 0.34], [-0.9, 0.34], [-0.9, -0.34], [0.05, -0.34], [0.05, -0.78]]
        pts.forEach(([x, y], i) => (i ? a.lineTo(x, y) : a.moveTo(x, y)))
        a.closePath()
        return new THREE.ShapeGeometry(a)
      })
    case 'square':
    case 'cell':
      return geo('msq', () => new THREE.PlaneGeometry(2, 2))
    default:
      return geo('mdot', () => new THREE.CircleGeometry(1, 36))
  }
}
export function flatMat(color: string, alpha = 1) {
  return new THREE.MeshBasicMaterial({ color: colorOf(color), transparent: true, opacity: alpha, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
}
export { colorOf }
