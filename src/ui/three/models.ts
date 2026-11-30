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
function starPath(c: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 ? R * 0.45 : R
    c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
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

/** 軍棋方塊頂面：底色＋字（或一顆星） */
function tileFace(l: Extract<Look, { k: 'tile' }>) {
  const key = `t|${l.color}|${l.text}|${l.star}|${l.w}|${l.d}`
  return faceTexture(
    key,
    (c, n) => {
      const h = Math.round((n * l.d) / l.w)
      c.canvas.height = h
      c.fillStyle = cssColor(l.color)
      c.fillRect(0, 0, n, h)
      c.fillStyle = cssColor('var(--color-card)')
      if (l.text) {
        c.font = `900 ${h * 0.66}px ${FONT}`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(l.text, n / 2, h / 2 + h * 0.04)
      } else if (l.star) {
        starPath(c, n / 2, h / 2, h * 0.26)
        c.fill()
      }
    },
    256,
  )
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

// ── 西洋棋：照棋子的剪影車出來（底座都一樣） ──
const BASE: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 0.13],
  [0.92, 0.2],
  [0.86, 0.27],
  [0.64, 0.34],
]
const CHESS: Record<string, [number, number][]> = {
  P: [...BASE, [0.46, 0.48], [0.32, 0.9], [0.46, 0.98], [0.46, 1.04], [0.24, 1.08], [0, 1.08]],
  R: [...BASE, [0.54, 0.44], [0.5, 1.22], [0.66, 1.3], [0.66, 1.62], [0.5, 1.62], [0.5, 1.5], [0, 1.5]],
  B: [...BASE, [0.46, 0.48], [0.3, 1.02], [0.46, 1.1], [0.3, 1.16], [0.38, 1.42], [0.33, 1.7], [0.2, 1.86], [0, 1.92]],
  Q: [...BASE, [0.5, 0.48], [0.32, 1.24], [0.52, 1.32], [0.34, 1.38], [0.58, 1.95], [0.48, 2.0], [0, 2.0]],
  K: [...BASE, [0.52, 0.48], [0.34, 1.32], [0.54, 1.42], [0.36, 1.48], [0.5, 2.02], [0.4, 2.08], [0, 2.08]],
  N: [...BASE, [0.56, 0.44], [0.62, 0.56], [0, 0.56]],
}
/** 馬頭的剪影（往 +x 是馬嘴） */
function knightHead() {
  const s = new THREE.Shape()
  const p: [number, number][] = [
    [-0.48, 0.5],
    [0.5, 0.5],
    [0.42, 0.88],
    [0.16, 1.12],
    [0.56, 1.32],
    [0.66, 1.56],
    [0.48, 1.72],
    [0.12, 1.96],
    [-0.02, 2.16],
    [-0.12, 1.94],
    [-0.36, 1.78],
    [-0.52, 1.32],
  ]
  s.moveTo(p[0][0], p[0][1])
  for (const [x, y] of p.slice(1)) s.lineTo(x, y)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.44, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 4 })
  g.translate(0, 0, -0.22)
  g.computeVertexNormals()
  return g
}
function chessPiece(l: Extract<Look, { k: 'chess' }>) {
  const body = l.light ? 'var(--color-card)' : 'var(--color-ink)'
  const line = l.light ? 'var(--color-ink)' : 'var(--color-card)'
  const g = new THREE.Group()
  g.add(solid(geo(`c${l.kind}`, () => lathe(CHESS[l.kind])), body, line, 0.06))
  const ball = (r: number, x: number, y: number, z = 0) => {
    const b = solid(geo(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14)), body, line, 0.05)
    b.position.set(x, y, z)
    g.add(b)
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z = 0) => {
    const b = solid(geo(`b${w}${h}${d}`, () => new THREE.BoxGeometry(w, h, d)), body, line, 0.05)
    b.position.set(x, y, z)
    g.add(b)
  }
  if (l.kind === 'P') ball(0.34, 0, 1.36)
  if (l.kind === 'R') for (let i = 0; i < 4; i++) box(0.26, 0.2, 0.26, Math.cos((i * Math.PI) / 2) * 0.5, 1.72, Math.sin((i * Math.PI) / 2) * 0.5)
  if (l.kind === 'B') ball(0.09, 0, 1.98)
  if (l.kind === 'Q') {
    for (let i = 0; i < 8; i++) ball(0.09, Math.cos((i * Math.PI) / 4) * 0.48, 2.02, Math.sin((i * Math.PI) / 4) * 0.48)
    ball(0.13, 0, 2.12)
  }
  if (l.kind === 'K') {
    box(0.13, 0.46, 0.13, 0, 2.3)
    box(0.36, 0.12, 0.13, 0, 2.36)
  }
  if (l.kind === 'N') {
    const head = solid(geo('nh', knightHead), body, line, 0.05)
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
      height = { K: 2.4, Q: 2.25, B: 2.05, R: 1.82, N: 2.16, P: 1.7 }[l.kind]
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
    case 'tile': {
      // 軍棋：圓角方塊（寬 w、深 d，半徑 1 當作 1 單位），頂面寫字
      const shape = new THREE.Shape()
      const w = l.w / 2
      const d = l.d / 2
      const r = Math.min(w, d) * 0.22
      shape.moveTo(-w + r, -d)
      shape.lineTo(w - r, -d)
      shape.quadraticCurveTo(w, -d, w, -d + r)
      shape.lineTo(w, d - r)
      shape.quadraticCurveTo(w, d, w - r, d)
      shape.lineTo(-w + r, d)
      shape.quadraticCurveTo(-w, d, -w, d - r)
      shape.lineTo(-w, -d + r)
      shape.quadraticCurveTo(-w, -d, -w + r, -d)
      const th = Math.min(l.w, l.d) * 0.36
      const eg = geo(`tile${l.w}${l.d}`, () => {
        const e = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false, curveSegments: 6 })
        e.rotateX(-Math.PI / 2)
        e.computeVertexNormals()
        return e
      })
      g.add(solid(eg, l.color, 'var(--color-ink)', 0.05))
      const c = cap(tileFace(l), th + 0.06, { w: l.w * 0.86, d: l.d * 0.82 })
      g.add(c)
      height = th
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
export function markGeo(kind: string): THREE.BufferGeometry {
  switch (kind) {
    case 'ring':
      return geo('mring', () => new THREE.RingGeometry(0.8, 1, 48))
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
