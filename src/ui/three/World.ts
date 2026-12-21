// 3D 世界：一張 WebGL 畫布畫棋盤＋棋子。照棋盤元件給的場景描述（types.ts）建模型；
// 狀態一變就比對前後：同一顆移動＝滑／跳過去、新出現＝落下、不見了＝飄走、黑白棋換顏色＝翻面。
// 相機：繞著棋盤中心轉（傾斜 tilt、旋轉 spin、遠近 zoom）；「平放」＝正上方往下看、大小剛好跟 2D 棋盤一樣（切換時接得起來）。
import * as THREE from 'three'
import { flatMat, lookKey, makeBar, makeBeacon, makePiece, markGeo, toon } from './models'
import { cssColor } from './useScene'
import type { Bar, BoardLook, LastMove, Mark, Piece, Scene3D } from './types'

export interface View {
  /** 仰角（90＝正上方往下看＝跟 2D 一樣） */
  elev: number
  /** 繞著棋盤轉幾度 */
  spin: number
  /** 拉近拉遠（1＝剛好放得下） */
  zoom: number
  /** 兩指平移：整個畫面往右、往下移幾 css px（0＝置中） */
  panX?: number
  panY?: number
}

interface Live {
  obj: THREE.Group
  look: string
  piece: Piece
  /** 現在的位置（世界座標，底部） */
  pos: THREE.Vector3
  scale: number
  anim: Anim | null
  lift: number
  /** 拖著（跟著手指） */
  held: THREE.Vector3 | null
  fade: number
}
interface Anim {
  kind: 'move' | 'drop' | 'gone' | 'flip' | 'fall'
  /** 翻到一半時要做的事（暗棋翻開：翻到側面時換成新的那面） */
  mid?: () => void
  t0: number
  ms: number
  from: THREE.Vector3
  to: THREE.Vector3
  arc: number
  done?: () => void
  sink?: boolean
  /** 被吃子撞飛（翻滾著飛出去） */
  knock?: boolean
  /** 立著的棋盤：從上面的開口抽出去（照 from → to 移動、淡掉） */
  rise?: boolean
}

const easeOut = (x: number) => 1 - (1 - x) ** 3
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
const now = () => performance.now()

export class World {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400)
  canvas: HTMLCanvasElement
  /** 畫布大小（css px）＝棋盤那一格的大小 */
  W = 1
  H = 1
  /** 1 個 css px 是多少世界單位 */
  unit = 0.01
  /** 棋盤表面的高度（世界座標） */
  top = 0.3
  /** 棋子、記號站的地方比棋盤表面高多少（世界座標；步步為營的格子凸起來，棋子站在格子上） */
  floor = 0
  view: View = { elev: 90, spin: 0, zoom: 1 }
  private center = new THREE.Vector3()
  /** 立著的棋盤（四子棋）：整組棋盤、棋子、記號轉 90 度立起來，相機的仰角改成從正前方算 */
  upright = false
  /** 立著的棋盤：棋盤上緣（世界座標 z，轉之前）——掉下來的子從這上面開始掉 */
  private upTop = 0
  private tilt = new THREE.Group()
  private boardGroup = new THREE.Group()
  private pieceGroup = new THREE.Group()
  private markGroup = new THREE.Group()
  private barGroup = new THREE.Group()
  private lineGroup = new THREE.Group()
  /** 上一步：地上的圈＋浮在棋子頂上的倒三角 */
  private lastGroup = new THREE.Group()
  private lastKey = ''
  private beacons: { obj: THREE.Group; x: number; y: number; r: number; h: number; born: number }[] = []
  private boardKey = ''
  private boardBox = new THREE.Box3()
  private live = new Map<string, Live>()
  private bars = new Map<string, { obj: THREE.Group; key: string; born: number }>()
  private marks: { mesh: THREE.Mesh; pulse: boolean; base: number; alpha: number }[] = []
  private dying: Live[] = []
  /** 吃子的火花（還沒開始的 obj 是 null） */
  private sparks: { t0: number; pos: THREE.Vector3; scale: number; obj: THREE.Group | null; parts?: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3 }[]; ring?: THREE.Mesh }[] = []
  /** 棋盤座標 → 畫布 css px（每次換場景時算） */
  toPx: (x: number, y: number) => [number, number] = (x, y) => [x, y]
  /** 棋盤座標的 1 單位＝幾個 css px */
  pxPerUnit = 1
  private raf = 0
  private stopped = false
  private sun: THREE.DirectionalLight
  private catcher: THREE.Mesh
  reduce = false
  /** 第一次照場景擺好之後才播「落下」動畫（剛切到 3D 時棋子要跟 2D 一模一樣地接上） */
  private settled = false

  /** lite：設定「減少動畫效果」開著——解析度再低一點、影子用比較便宜的算法 */
  constructor(canvas: HTMLCanvasElement, opts: { lowGpu: boolean; lite?: boolean }) {
    this.canvas = canvas
    // 省電：不要求高效能 GPU 模式；手機（觸控）解析度最多 1.5 倍，畫面差不多、GPU 少畫將近一半
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: touch ? 'low-power' : 'default' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.lite ? 1.25 : opts.lowGpu || touch ? 1.5 : 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = opts.lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
    this.renderer.setClearColor(0x000000, 0)
    // 光：天空光＋一盞從左上方照過來的太陽（棋子的影子落在右下，跟 2D 的實心偏移陰影同一個方向）
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfbb, 1.35))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.castShadow = true
    sun.shadow.mapSize.set(opts.lowGpu || opts.lite ? 1024 : 2048, opts.lowGpu || opts.lite ? 1024 : 2048)
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 3
    this.scene.add(sun, sun.target)
    this.sun = sun
    // 接影子的透明地板（棋盤的影子落在紙上）
    this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.22 }))
    this.catcher.rotation.x = -Math.PI / 2
    this.catcher.receiveShadow = true
    this.scene.add(this.catcher)
    this.tilt.add(this.boardGroup, this.lineGroup, this.markGroup, this.barGroup, this.pieceGroup, this.lastGroup)
    this.scene.add(this.tilt)
    document.addEventListener('visibilitychange', this.onShow)
    this.wake()
  }

  dispose() {
    this.stopped = true
    cancelAnimationFrame(this.raf)
    document.removeEventListener('visibilitychange', this.onShow)
    this.renderer.dispose()
  }

  // ── 大小、座標 ──
  resize(W: number, H: number) {
    this.dirty = true
    this.W = Math.max(1, W)
    this.H = Math.max(1, H)
    this.renderer.setSize(this.W, this.H, false)
    this.camera.aspect = this.W / this.H
    this.unit = 10 / Math.max(this.W, this.H)
    this.camera.updateProjectionMatrix()
    this.updateCamera()
  }
  /** 畫布 css px → 世界（棋盤表面上） */
  world(px: number, py: number, y = this.top) {
    return new THREE.Vector3((px - this.W / 2) * this.unit, y, (py - this.H / 2) * this.unit)
  }
  /** 世界 → 畫布 css px（xz 平面） */
  pxOf(v: THREE.Vector3): [number, number] {
    return [v.x / this.unit + this.W / 2, v.z / this.unit + this.H / 2]
  }
  /** 世界 → 畫布上看到的位置（css px） */
  project(v: THREE.Vector3): [number, number] {
    const p = this.tilt.localToWorld(v.clone()).project(this.camera)
    return [((p.x + 1) / 2) * this.W, ((1 - p.y) / 2) * this.H]
  }
  /** 畫布上的點（css px）往裡面打：先看打到哪顆棋子，沒有就看打到棋盤表面的哪裡（回傳棋盤表面上的 css px 位置） */
  /** pick 要不要先看棋子（拖著棋子時只看棋盤表面） */
  pickPieces = true
  pick(sx: number, sy: number): { px: number; py: number; piece?: string } | null {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1), this.camera)
    // 點得到的記號（浮起來的箭頭）先算：照它在棋盤上的位置
    for (const h of ray.intersectObjects(this.markGroup.children, false)) {
      const at = h.object.userData.hit as THREE.Vector3 | undefined
      if (at) {
        const [px, py] = this.pxOf(at)
        return { px, py }
      }
    }
    const hits = this.pickPieces ? ray.intersectObjects(this.pieceGroup.children, true) : []
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object
      while (o && o.parent !== this.pieceGroup) o = o.parent
      const id = o?.userData.id as string | undefined
      const l = id ? this.live.get(id) : undefined
      if (l && !l.piece.ghost) {
        const [px, py] = this.pxOf(l.pos)
        return { px, py, piece: id }
      }
    }
    // 立著的棋盤：打到正面（世界座標 z＝棋盤厚度那一面），再換回轉之前的座標
    const plane = this.upright ? new THREE.Plane(new THREE.Vector3(0, 0, 1), -this.top) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.top)
    const p = new THREE.Vector3()
    if (!ray.ray.intersectPlane(plane, p)) return null
    if (this.upright) this.tilt.worldToLocal(p)
    const [px, py] = this.pxOf(p)
    return { px, py }
  }
  /** 這個畫布上的點有沒有打到棋盤（含棋子） */
  onBoard(sx: number, sy: number) {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((sx / this.W) * 2 - 1, -(sy / this.H) * 2 + 1), this.camera)
    return ray.intersectObjects([this.boardGroup, this.pieceGroup, this.markGroup], true).length > 0
  }

  // ── 相機 ──
  /** 正上方往下看、棋盤剛好跟 2D 一樣大的距離 */
  flatDist() {
    return (this.H * this.unit) / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
  }
  setView(v: Partial<View>) {
    Object.assign(this.view, v)
    this.updateCamera()
  }
  /** 照角度擺相機：仰角 90 時剛好是 2D 的樣子；斜了就照棋盤（含棋子高度）放得下的距離 */
  /** 下一格畫面要重畫（設成 true 時，停著的畫面迴圈會被叫醒） */
  private _dirty = true
  get dirty() {
    return this._dirty
  }
  set dirty(v: boolean) {
    this._dirty = v
    if (v) this.wake()
  }
  /** 叫醒畫面迴圈（省電：沒有東西在動時整個停掉，不是每一格醒來看一下） */
  wake() {
    if (!this.raf && !this.stopped) this.raf = requestAnimationFrame(this.loop)
  }
  updateCamera() {
    this.dirty = true
    const { elev, spin, zoom } = this.view
    const flat = this.flatDist()
    const t = THREE.MathUtils.clamp((90 - elev) / 40, 0, 1)
    const fit = this.fitFor(elev, spin)
    const d = (flat + (fit.d - flat) * easeInOut(t)) / zoom
    const c = this.center.copy(this.flatCenter()).lerp(fit.c, easeInOut(t))
    this.place(elev, spin, d, c)
    // 平移：相機往反方向挪（手指往右拉＝棋盤往右走），換算成這個距離下一個 css px 是多少
    const px = this.view.panX ?? 0
    const py = this.view.panY ?? 0
    if (px || py) {
      const per = (2 * d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.H
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
      this.camera.position.addScaledVector(right, -px * per).addScaledVector(up, py * per)
      this.camera.updateMatrixWorld()
    }
  }
  /** 跟 2D 一模一樣的時候相機對準的點：棋盤表面、畫布正中間（立著的棋盤要轉過去） */
  private flatCenter() {
    const c = new THREE.Vector3(0, this.top, 0)
    if (this.upright) {
      this.tilt.updateMatrixWorld()
      this.tilt.localToWorld(c)
    }
    return c
  }
  private place(elev: number, spin: number, d: number, c: THREE.Vector3) {
    // 立著的棋盤：仰角 90（跟 2D 一樣）＝從正前方平平地看
    const e = THREE.MathUtils.degToRad(this.upright ? 90 - elev : elev)
    const s = THREE.MathUtils.degToRad(spin)
    this.camera.position.set(c.x + d * Math.sin(s) * Math.cos(e), c.y + d * Math.sin(e), c.z + d * Math.cos(s) * Math.cos(e))
    this.camera.rotation.set(-e, s, 0, 'YXZ')
    this.camera.updateMatrixWorld()
  }
  /** 預設要把棋盤放進畫布的哪一塊（畫布 css px）；沒給就是整張畫布。畫布鋪滿整個對局畫面，棋盤預設照原本棋盤那一格的大小擺 */
  focus: { x: number; y: number; w: number; h: number } | null = null
  /** 這個角度下，棋盤（加上棋子的高度）剛好放得進 focus、置中的距離與中心 */
  private fitFor(elev: number, spin: number) {
    const b = this.boardBox
    if (b.isEmpty()) return { d: this.flatDist(), c: this.flatCenter() }
    const f = this.focus ?? { x: 0, y: 0, w: this.W, h: this.H }
    // focus 在 NDC（-1～1）裡的範圍
    const fx0 = (f.x / this.W) * 2 - 1
    const fx1 = ((f.x + f.w) / this.W) * 2 - 1
    const fy0 = 1 - ((f.y + f.h) / this.H) * 2
    const fy1 = 1 - (f.y / this.H) * 2
    const fw = (fx1 - fx0) * 0.95
    const fh = (fy1 - fy0) * 0.93
    const pts: THREE.Vector3[] = []
    const hy = this.top + (b.max.x - b.min.x) * 0.09
    if (this.upright) {
      for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) for (const y of [b.min.y, b.max.y]) pts.push(new THREE.Vector3(x, y, z))
    } else for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) for (const y of [0, hy]) pts.push(new THREE.Vector3(x, y, z))
    const bounds = () => {
      let x0 = Infinity
      let x1 = -Infinity
      let y0 = Infinity
      let y1 = -Infinity
      let behind = false
      for (const p of pts) {
        const q = p.clone().project(this.camera)
        if (q.z >= 1) behind = true
        x0 = Math.min(x0, q.x)
        x1 = Math.max(x1, q.x)
        y0 = Math.min(y0, q.y)
        y1 = Math.max(y1, q.y)
      }
      return { x0, x1, y0, y1, behind }
    }
    let c = this.flatCenter()
    let hi = 200
    for (let pass = 0; pass < 3; pass++) {
      let lo = 0.5
      hi = 200
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2
        this.place(elev, spin, mid, c)
        const q = bounds()
        if (!q.behind && q.x1 - q.x0 <= fw && q.y1 - q.y0 <= fh) hi = mid
        else lo = mid
      }
      // 置中到 focus 的中心
      this.place(elev, spin, hi, c)
      const q = bounds()
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
      const halfH = hi * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
      const halfW = halfH * this.camera.aspect
      c = c.clone().add(right.multiplyScalar(((q.x0 + q.x1) / 2 - (fx0 + fx1) / 2) * halfW)).add(up.multiplyScalar(((q.y0 + q.y1) / 2 - (fy0 + fy1) / 2) * halfH))
    }
    return { d: hi, c }
  }

  // ── 場景 ──
  /** 換場景：棋盤（形狀、表面變了才重做）、棋子比對前後做動畫、記號重畫 */
  apply(s: Scene3D, toPx: (x: number, y: number) => [number, number], pxPerUnit: number) {
    this.dirty = true
    this.toPx = toPx
    this.pxPerUnit = pxPerUnit
    const bk = `${s.board.key ?? ''}|${s.board.ridges?.length ?? 0}|${s.board.prisms?.length ?? 0}|${s.board.walls?.length ?? 0}|${JSON.stringify(s.board.outline ?? s.board.rect)}|${this.W}x${this.H}|${toPx(0, 0)}|${pxPerUnit}`
    if (bk !== this.boardKey) {
      this.boardKey = bk
      this.buildBoard(s.board)
      this.updateCamera()
    }
    this.syncPieces(s.pieces)
    this.syncBars(s.bars ?? [])
    this.syncMarks(s.marks ?? [])
    this.syncLines(s.lines ?? [])
    this.syncLast(s.last ?? [])
    this.settled = true
  }

  private u(n: number) {
    return n * this.pxPerUnit * this.unit
  }
  private at(x: number, y: number, h = this.top) {
    const [px, py] = this.toPx(x, y)
    return this.world(px, py, h)
  }

  /** 棋盤：外形擠出厚度（側面墨黑），表面貼上畫好的圖（照遊戲的顏色＋細細的紋路）；底下再墊一塊往右下偏的墨黑底座 */
  private buildBoard(b: BoardLook) {
    this.floor = this.u(b.floor ?? 0)
    for (const c of [...this.boardGroup.children]) {
      this.boardGroup.remove(c)
      c.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      })
    }
    const outline: [number, number][] = b.outline ?? (() => {
      const [x, y, w, h] = b.rect!
      const r = Math.min(b.round ?? 0, w / 2, h / 2)
      if (!r) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][]
      const pts: [number, number][] = []
      const corner = (cx: number, cy: number, a0: number) => {
        for (let i = 0; i <= 6; i++) {
          const a = a0 + (i / 6) * (Math.PI / 2)
          pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
        }
      }
      corner(x + w - r, y + r, -Math.PI / 2)
      corner(x + w - r, y + h - r, 0)
      corner(x + r, y + h - r, Math.PI / 2)
      corner(x + r, y + r, Math.PI)
      return pts
    })()
    // 世界座標的外形
    const wp = outline.map(([x, y]) => this.at(x, y, 0))
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of wp) {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minZ = Math.min(minZ, p.z)
      maxZ = Math.max(maxZ, p.z)
    }
    this.top = Math.max(0.12, this.u(b.thick))
    this.upright = !!b.upright
    if (b.upright) {
      this.buildUpright(b, outline, wp, minX, maxX, minZ, maxZ)
      return
    }
    this.tilt.rotation.set(0, 0, 0)
    this.tilt.position.set(0, 0, 0)
    const shape = new THREE.Shape(wp.map((p) => new THREE.Vector2(p.x, -p.z)))
    const make = (depth: number) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.12, bevelSize: Math.min(depth * 0.12, 0.03), bevelSegments: 2 })
      g.rotateX(-Math.PI / 2)
      // 頂面的貼圖座標：照世界的 x、z 對到畫好的圖
      const pos = g.attributes.position
      const uv = g.attributes.uv
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - minX) / (maxX - minX), 1 - (pos.getZ(i) - minZ) / (maxZ - minZ))
      uv.needsUpdate = true
      g.computeVertexNormals()
      return g
    }
    const depth = this.top * 0.88
    const geo = make(depth)
    geo.translate(0, this.top - depth - this.top * 0.12, 0)
    // 表面的圖
    const tex = this.paintBoard(b, outline, minX, maxX, minZ, maxZ)
    const topMat = new THREE.MeshToonMaterial({ map: tex, gradientMap: toon('#fff').gradientMap })
    const sideMat = toon(b.side ?? 'var(--color-ink)')
    const board = new THREE.Mesh(geo, [topMat, sideMat])
    board.castShadow = true
    board.receiveShadow = true
    this.boardGroup.add(board)
    this.buildRidges(b)
    this.buildPrisms(b)
    this.buildWalls(b)
    // 墊在底下、往右下偏的墨黑底座（2D 的實心偏移陰影做成實體）
    const slab = new THREE.Mesh(make(this.top * 0.55), toon('var(--color-ink)'))
    const off = this.u(1) * 0 + (maxX - minX) * 0.012
    slab.position.set(off, 0, off * 1.2)
    slab.receiveShadow = true
    this.boardGroup.add(slab)
    this.boardBox.setFromPoints([new THREE.Vector3(minX, 0, minZ), new THREE.Vector3(maxX, this.top, maxZ)])
    // 太陽照的範圍跟著棋盤大小
    const R = Math.max(maxX - minX, maxZ - minZ)
    this.sun.position.set(-R * 0.75, R * 1.05, -R * 0.55)
    this.sun.target.position.set(0, 0, 0)
    const cam = this.sun.shadow.camera
    cam.left = -R
    cam.right = R
    cam.top = R
    cam.bottom = -R
    cam.near = 0.1
    cam.far = R * 4
    cam.updateProjectionMatrix()
    this.catcher.position.y = 0
  }

  /**
   * 立著的棋盤（四子棋）：前後兩片挖了圓洞的木板，中間夾著一道縫（子在縫裡、從洞看得到），
   * 左右下三邊封起來、上面開口；底下插在一個木頭底座裡。整組（連棋子、記號）轉 90 度立起來，正面朝相機。
   * 轉之前照平放的方式建（y＝往外、xz＝棋盤平面），棋子照樣放在 top＋floor（floor 是負的＝沉到縫中間）。
   */
  private buildUpright(b: BoardLook, outline: [number, number][], wp: THREE.Vector3[], minX: number, maxX: number, minZ: number, maxZ: number) {
    const up = b.upright!
    const T = this.top
    const pT = Math.min(this.u(up.panel), T * 0.45)
    const tex = this.paintBoard(b, outline, minX, maxX, minZ, maxZ)
    const wood = new THREE.MeshToonMaterial({ map: tex, gradientMap: toon('#fff').gradientMap })
    const ink = new THREE.LineBasicMaterial({ color: new THREE.Color().setStyle(cssColor('var(--color-ink)'), THREE.SRGBColorSpace) })
    const uvOf = (g: THREE.BufferGeometry) => {
      const pos = g.attributes.position
      const uv = g.attributes.uv
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - minX) / (maxX - minX), 1 - (pos.getZ(i) - minZ) / (maxZ - minZ))
      uv.needsUpdate = true
    }
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
      const m = new THREE.Mesh(g, mat)
      m.position.y = y
      m.castShadow = true
      m.receiveShadow = true
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), ink)
      e.position.y = y
      this.boardGroup.add(m, e)
    }
    // 前後兩片有洞的板子
    const holeR = this.u(up.r)
    const holes = up.holes.map(([x, y]) => this.at(x, y, 0))
    const panel = () => {
      const shape = new THREE.Shape(wp.map((p) => new THREE.Vector2(p.x, -p.z)))
      for (const h of holes) {
        const path = new THREE.Path()
        path.absarc(h.x, -h.z, holeR, 0, Math.PI * 2, true)
        shape.holes.push(path)
      }
      const g = new THREE.ExtrudeGeometry(shape, { depth: pT, bevelEnabled: false, curveSegments: 28 })
      g.rotateX(-Math.PI / 2)
      uvOf(g)
      g.computeVertexNormals()
      return g
    }
    add(panel(), wood, 0)
    add(panel(), wood, T - pT)
    // 中間的縫：左右、下面封起來（上面開口）
    const side = Math.max(0.01, (holes.length ? Math.min(holes[0].x - holeR - minX, maxZ - holes[holes.length - 1].z - holeR) : 0.05) * 0.8)
    const strip = (x0: number, x1: number, z0: number, z1: number) => {
      const g = new THREE.BoxGeometry(x1 - x0, T - 2 * pT, z1 - z0)
      g.translate((x0 + x1) / 2, T / 2, (z0 + z1) / 2)
      uvOf(g)
      return g
    }
    add(strip(minX, minX + side, minZ, maxZ), wood, 0)
    add(strip(maxX - side, maxX, minZ, maxZ), wood, 0)
    add(strip(minX + side, maxX - side, maxZ - side, maxZ), wood, 0)
    // 底座：比板子寬一點、前後伸出去，板子下緣插在裡面
    const trayH = this.u(up.tray ?? 4)
    const trayD = T * 2.6
    const mx = (maxX - minX) * 0.05
    const inset = trayH * 0.35
    const tg = new THREE.BoxGeometry(maxX - minX + mx * 2, trayD, trayH + inset)
    tg.translate((minX + maxX) / 2, T / 2, maxZ - inset + (trayH + inset) / 2)
    uvOf(tg)
    add(tg, toon(up.base ?? '#c9a066'), 0)
    // 立起來：轉之前的 +y（往外）變成世界的 +z（朝相機），+z（往下）變成世界的 -y；底座底部貼地
    this.tilt.rotation.set(Math.PI / 2, 0, 0)
    this.tilt.position.set(0, maxZ + trayH, 0)
    this.tilt.updateMatrixWorld(true)
    this.upTop = minZ
    this.boardBox.setFromObject(this.boardGroup)
    const sz = this.boardBox.getSize(new THREE.Vector3())
    const R = Math.max(sz.x, sz.y, sz.z) * 1.4
    // 太陽從左前上方照，影子落在後面右邊的地上
    this.sun.position.set(-R * 0.6, R * 1.1, R * 0.9)
    this.sun.target.position.set(0, 0, 0)
    const cam = this.sun.shadow.camera
    cam.left = -R
    cam.right = R
    cam.top = R
    cam.bottom = -R
    cam.near = 0.1
    cam.far = R * 4
    cam.updateProjectionMatrix()
    this.catcher.position.y = 0
  }

  /** 棋盤表面微微凸起的線、邊框、格子、邊牆：同顏色的合成一個 InstancedMesh（幾百段也不慢） */
  private buildRidges(b: BoardLook) {
    const list = b.ridges ?? []
    if (!list.length) return
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
    const groups = new Map<string, typeof list>()
    for (const r of list) {
      const k = `${r.color}|${r.edge ? 1 : 0}`
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k)!.push(r)
    }
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const outline = new THREE.MeshBasicMaterial({ color: new THREE.Color().setStyle(cssColor('var(--color-ink)'), THREE.SRGBColorSpace), side: THREE.BackSide })
    const up = new THREE.Vector3(0, 1, 0)
    for (const [k, rs] of groups) {
      const edge = k.endsWith('|1')
      // 有外框的（牆）：另外放一個稍微大一圈、只畫背面的墨黑方塊當外框（不能用推法線的外框：長條拉長後框會變粗）
      const passes: [THREE.Material, number][] = [[toon(rs[0].color), 0]]
      if (edge) passes.unshift([outline, Math.max(0.025, this.u(0.35))])
      for (const [mat, d] of passes) {
        const inst = new THREE.InstancedMesh(box, mat, rs.length)
        rs.forEach((r, i) => {
          const a = this.at(r.x1, r.y1)
          const c = this.at(r.x2, r.y2)
          const len = Math.max(a.distanceTo(c), 1e-4) + (edge ? this.u(r.w) : 0)
          q.setFromAxisAngle(up, -Math.atan2(c.z - a.z, c.x - a.x))
          m4.compose(a.clone().add(c).multiplyScalar(0.5).setY(this.top - 0.002 - d), q, new THREE.Vector3(len + 2 * d, this.u(r.h) + 2 * d, this.u(r.w) + 2 * d))
          inst.setMatrixAt(i, m4)
        })
        inst.castShadow = edge && !d
        inst.receiveShadow = true
        this.boardGroup.add(inst)
      }
    }
  }

  /**
   * 連續的邊牆：沿折線兩側各推出半個寬度（轉角用斜接），擠出高度做成一整塊；
   * 外框是一樣做法、每邊再寬一點點、只畫背面的墨黑塊（整條連續，不會在轉角穿出來）。
   * 牆本身兩端各縮一點點：跟別的牆接起來的地方露出一小塊墨黑當分隔
   */
  private buildWalls(b: BoardLook) {
    const ink = new THREE.MeshBasicMaterial({ color: new THREE.Color().setStyle(cssColor('var(--color-ink)'), THREE.SRGBColorSpace), side: THREE.BackSide })
    for (const w of b.walls ?? []) {
      const P = w.pts.map(([x, y]) => this.at(x, y)).map((v) => new THREE.Vector2(v.x, v.z))
      if (P.length < 2) continue
      const hw = this.u(w.w) / 2
      const h = this.u(w.h)
      const d = Math.max(0.02, this.u(0.32))
      const strip = (half: number, trim: number) => {
        const pts = P.map((p) => p.clone())
        // 兩端往裡縮（負的＝往外伸）
        const a = pts[1].clone().sub(pts[0]).normalize()
        pts[0].addScaledVector(a, trim)
        const z = pts[pts.length - 1].clone().sub(pts[pts.length - 2]).normalize()
        pts[pts.length - 1].addScaledVector(z, -trim)
        const L: THREE.Vector2[] = []
        const Rt: THREE.Vector2[] = []
        pts.forEach((p, i) => {
          const dIn = i > 0 ? p.clone().sub(pts[i - 1]).normalize() : pts[1].clone().sub(p).normalize()
          const dOut = i < pts.length - 1 ? pts[i + 1].clone().sub(p).normalize() : dIn
          const n1 = new THREE.Vector2(-dIn.y, dIn.x)
          const n2 = new THREE.Vector2(-dOut.y, dOut.x)
          const m = n1.clone().add(n2)
          if (m.lengthSq() < 1e-8) m.copy(n1)
          m.normalize()
          const len = Math.min(half / Math.max(0.3, m.dot(n1)), half * 3)
          L.push(p.clone().addScaledVector(m, len))
          Rt.push(p.clone().addScaledVector(m, -len))
        })
        const shape = new THREE.Shape()
        const ring = [...L, ...Rt.reverse()]
        // 擠出方向是 z；轉 -90 度後 (x, y, z) → (x, z, -y)：形狀的 y 放 -z
        ring.forEach((v, i) => (i ? shape.lineTo(v.x, -v.y) : shape.moveTo(v.x, -v.y)))
        shape.closePath()
        return shape
      }
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(strip(hw, d * 0.6), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), toon(w.color))
      body.position.y = this.top - 0.002
      body.castShadow = true
      body.receiveShadow = true
      const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(strip(hw + d, -d * 0.4), { depth: h + d * 2, bevelEnabled: false }).rotateX(-Math.PI / 2), ink)
      edge.position.y = this.top - 0.002 - d
      this.boardGroup.add(edge, body)
    }
  }

  /** 微微凸起的多邊形：外形擠出高度（只有幾塊，不用合成） */
  private buildPrisms(b: BoardLook) {
    for (const pr of b.prisms ?? []) {
      const shape = new THREE.Shape()
      pr.pts.forEach(([x, y], i) => {
        const w = this.at(x, y)
        // 擠出方向是 z；轉 -90 度後 (x, y, z) → (x, z, -y)：形狀的 y 放 -z
        if (i) shape.lineTo(w.x, -w.z)
        else shape.moveTo(w.x, -w.z)
      })
      const geo = new THREE.ExtrudeGeometry(shape, { depth: this.u(pr.h), bevelEnabled: false }).rotateX(-Math.PI / 2)
      const mesh = new THREE.Mesh(geo, toon(pr.color))
      mesh.position.y = this.top - 0.002
      mesh.receiveShadow = true
      this.boardGroup.add(mesh)
    }
  }

  /** 把棋盤表面畫到一張圖上：遊戲自己的畫法＋紋路（木頭的細紋或紙的顆粒） */
  private paintBoard(b: BoardLook, outline: [number, number][], minX: number, maxX: number, minZ: number, maxZ: number) {
    const ww = maxX - minX
    const wd = maxZ - minZ
    const max = 2048
    const k = Math.min(max / Math.max(ww, wd), 3 / this.unit)
    const cv = document.createElement('canvas')
    cv.width = Math.max(2, Math.round(ww * k))
    cv.height = Math.max(2, Math.round(wd * k))
    const c = cv.getContext('2d')!
    // 棋盤座標 → 這張圖的像素：棋盤座標 → css px → 世界 → 圖
    const [ox, oy] = this.toPx(0, 0)
    const [ax] = this.toPx(1, 0)
    const [, by] = this.toPx(0, 1)
    const sx = (ax - ox) * this.unit * k
    const sy = (by - oy) * this.unit * k
    const tx = ((ox - this.W / 2) * this.unit - minX) * k
    const ty = ((oy - this.H / 2) * this.unit - minZ) * k
    c.save()
    c.beginPath()
    outline.forEach(([x, y], i) => {
      const px = tx + x * sx
      const py = ty + y * sy
      if (i) c.lineTo(px, py)
      else c.moveTo(px, py)
    })
    c.closePath()
    c.clip()
    c.setTransform(sx, 0, 0, sy, tx, ty)
    b.paint(c, Math.abs(sx))
    c.restore()
    // 紋路
    if (b.grain !== 'none') this.grain(c, cv.width, cv.height, b.grain ?? 'paper')
    const t = new THREE.CanvasTexture(cv)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    return t
  }
  /** 細細的紋路：木頭＝橫向細線（深淺不一）、紙＝印刷顆粒（固定的亂數，每次一樣） */
  private grain(c: CanvasRenderingContext2D, w: number, h: number, kind: 'wood' | 'paper') {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    c.save()
    c.globalCompositeOperation = 'multiply'
    if (kind === 'wood') {
      for (let y = 0; y < h; y += 2) {
        const a = 0.025 + rnd() * 0.05 + Math.max(0, Math.sin(y * 0.021 + rnd()) - 0.7) * 0.25
        c.fillStyle = `rgba(120, 70, 10, ${a.toFixed(3)})`
        c.fillRect(0, y + Math.sin(y * 0.05) * 1.5, w, 1 + rnd() * 1.5)
      }
    } else {
      const n = Math.round((w * h) / 90)
      for (let i = 0; i < n; i++) {
        c.fillStyle = `rgba(80, 70, 50, ${(0.04 + rnd() * 0.06).toFixed(3)})`
        c.fillRect(rnd() * w, rnd() * h, 1.2, 1.2)
      }
    }
    c.restore()
  }

  // ── 棋子 ──
  private syncPieces(list: Piece[]) {
    const next = new Map(list.map((p) => [p.id, p]))
    const gone: Live[] = []
    for (const [id, l] of this.live) if (!next.has(id)) gone.push(l)
    const added: Piece[] = []
    const changed: [Live, Piece, string][] = []
    for (const p of list) {
      const l = this.live.get(p.id)
      if (!l) {
        added.push(p)
        continue
      }
      const key = lookKey(p.look)
      if (key !== l.look) changed.push([l, p, key])
      else this.moveTo(l, p)
    }
    /** 從不見的棋子裡找這顆是從哪來的：有給 from 就照 from，不然挑最近的同樣棋子 */
    const source = (p: Piece, key: string) => {
      let best = p.from ? gone.findIndex((l) => l.piece.id === p.from && l.look === key) : -1
      // 立著的棋盤（四子棋）：預覽的淡子不見＋真的子出現不是「走過去」，真的子要從上面掉下來
      if (best < 0 && this.upright) return null
      if (best < 0) {
        let bd = Infinity
        const to = this.at(p.x, p.y, this.top + this.floor)
        gone.forEach((l, i) => {
          if (l.look !== key) return
          const d = l.pos.distanceTo(to)
          if (d < bd) {
            bd = d
            best = i
          }
        })
      }
      return best >= 0 ? gone.splice(best, 1)[0] : null
    }
    const take = (src: Live, p: Piece) => {
      this.live.delete(src.piece.id)
      src.obj.userData.id = p.id
      this.live.set(p.id, src)
      this.moveTo(src, p)
    }
    // 走過來的棋子（照 from 先配，免得孔明棋跳過的那顆被當成走過去的）
    let mover: Live | null = null
    const byFrom = [...added].sort((a, b) => Number(!a.from) - Number(!b.from))
    for (const p of byFrom) {
      const src = source(p, lookKey(p.look))
      if (!src) continue
      take(src, p)
      added.splice(added.indexOf(p), 1)
      if (p.hit) mover = src
    }
    // 同一格換了樣子：有同樣子的棋子不見了＝吃子（那顆走過來、原本的被吃掉）；不然是翻面、翻開、升王
    const captured: Live[] = []
    for (const [l, p, key] of changed) {
      const src = gone.length ? source(p, key) : null
      if (src) {
        this.live.delete(l.piece.id)
        captured.push(l)
        take(src, p)
        if (p.hit) mover = src
      } else this.turnOver(l, p, key)
    }
    captured.push(...gone)
    for (const l of captured) {
      if (mover && mover.anim?.kind === 'move' && !this.reduce) this.knock(l, mover.anim.t0 + mover.anim.ms * 0.86)
      else this.remove(l)
    }
    for (const p of added) this.add(p)
  }
  /** 吃子特效：棋子被撞飛（往外翻滾著飛起來、淡掉）＋火花＋地上一圈衝擊波 */
  private knock(l: Live, at: number) {
    this.forget(l)
    const from = l.obj.position.clone()
    const dir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize()
    l.anim = { kind: 'gone', t0: at, ms: 620, from, to: from.clone().add(dir.multiplyScalar(l.scale * 3.2)), arc: l.scale * 3, knock: true }
    this.dying.push(l)
    this.sparks.push({ t0: at, pos: from.clone(), scale: l.scale, obj: null })
  }

  private add(p: Piece) {
    const obj = makePiece(p.look)
    obj.userData.id = p.id
    const pos = this.at(p.x, p.y, this.top + this.floor)
    const scale = this.u(p.r)
    obj.scale.setScalar(scale)
    obj.position.copy(pos)
    const l: Live = { obj, look: lookKey(p.look), piece: p, pos: pos.clone(), scale, anim: null, lift: (p.lift ?? 0) * scale, held: null, fade: 1 }
    this.setGhost(l, !!p.ghost)
    this.pieceGroup.add(obj)
    this.live.set(p.id, l)
    if (!this.reduce && !p.ghost && this.settled && this.upright) {
      // 立著的棋盤：從上面的開口掉進那一行，照掉的距離越掉越快，落地彈一下
      const from = pos.clone()
      from.z = this.upTop - scale * 1.6
      const fall = Math.max(0, pos.z - from.z) / scale
      l.anim = { kind: 'fall', t0: now() + (p.delay ?? 0), ms: Math.round(260 + Math.sqrt(fall) * 95), from, to: pos.clone(), arc: 0 }
      l.obj.position.copy(from)
    } else if (!this.reduce && !p.ghost && this.settled) {
      l.anim = { kind: 'drop', t0: now() + (p.delay ?? 0), ms: 380, from: pos.clone().add(new THREE.Vector3(0, scale * 3, 0)), to: pos.clone(), arc: 0 }
    }
  }
  private moveTo(l: Live, p: Piece) {
    const to = this.at(p.x, p.y, this.top + this.floor)
    const scale = this.u(p.r)
    l.piece = p
    l.scale = scale
    this.setGhost(l, !!p.ghost)
    const wasHeld = !!l.held
    l.held = null
    if ((wasHeld || l.pos.distanceTo(to) > 1e-4) && !(l.anim?.kind === 'move' && l.anim.to.distanceTo(to) < 1e-4)) {
      // 從現在看到的位置過去（動畫到一半、剛放手的都接得上）
      const from = l.obj.position.clone()
      from.y = Math.max(from.y - l.lift, this.top)
      if (this.reduce) l.pos.copy(to)
      else {
        const dist = from.distanceTo(to)
        l.anim = { kind: 'move', t0: now() + (wasHeld ? 0 : p.delay ?? 0), ms: Math.min(620, 240 + dist * 55), from, to: to.clone(), arc: wasHeld ? 0 : Math.min(scale * 4, 0.25 + dist * 0.16) }
      }
      l.pos.copy(to)
    }
  }
  private turnOver(l: Live, p: Piece, key: string) {
    const flipper = l.obj.getObjectByName('flipper')
    const swap = () => {
      // 換成新的樣子（位置、縮放沿用）
      const obj = makePiece(p.look)
      obj.userData.id = p.id
      obj.scale.copy(l.obj.scale)
      obj.position.copy(l.obj.position)
      this.pieceGroup.remove(l.obj)
      this.pieceGroup.add(obj)
      l.obj = obj
      l.look = key
      this.setGhost(l, !!p.ghost)
    }
    l.piece = p
    if (this.reduce) {
      swap()
      this.moveTo(l, p)
      return
    }
    l.anim = {
      kind: 'flip',
      t0: now() + (p.delay ?? 0),
      ms: 520,
      from: l.pos.clone(),
      to: this.at(p.x, p.y, this.top + this.floor),
      arc: l.scale * 1.6,
      // 黑白棋：翻完（下面那一面朝上）才換；其他：翻到側面時換成新的
      mid: flipper ? undefined : swap,
      done: flipper
        ? () => {
            flipper.rotation.x = 0
            swap()
          }
        : undefined,
    }
    l.pos.copy(l.anim.to)
  }
  /** 拿掉這顆的登記（只在那個編號還是它的時候：吃子時攻方已經接手同一個編號，不能把攻方一起刪掉） */
  private forget(l: Live) {
    if (this.live.get(l.piece.id) === l) this.live.delete(l.piece.id)
  }
  private remove(l: Live) {
    this.forget(l)
    // 預覽的淡子直接消失（不然立著的棋盤上它會往上抽出去，跟真的子落下來交叉，看起來像子先飄上去再掉下來）
    if (this.reduce || l.piece.ghost) {
      this.pieceGroup.remove(l.obj)
      return
    }
    if (this.upright) {
      // 立著的棋盤：從上面的開口抽出去
      const to = l.pos.clone()
      to.z = this.upTop - l.scale * 2.4
      l.anim = { kind: 'gone', t0: now(), ms: 520, from: this.animPos(l), to, arc: 0, rise: true }
    } else l.anim = { kind: 'gone', t0: now(), ms: 480, from: this.animPos(l), to: l.pos.clone(), arc: 0, sink: l.piece.gone === 'sink' }
    this.dying.push(l)
  }
  private setGhost(l: Live, ghost: boolean) {
    if (!!l.obj.userData.ghost === ghost) return
    l.obj.userData.ghost = ghost
    l.obj.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (ghost) {
        if (!m.userData.solidMat) m.userData.solidMat = m.material
        const base = m.userData.solidMat as THREE.Material
        const g = base.clone()
        g.transparent = true
        g.opacity = 0.4
        g.depthWrite = false
        m.material = g
        m.castShadow = false
      } else if (m.userData.solidMat) {
        m.material = m.userData.solidMat
        m.castShadow = true
        delete m.userData.solidMat
      }
    })
  }
  private animPos(l: Live) {
    return l.obj.position.clone()
  }
  /** 剛切回 3D：下一次擺場景不播落下動畫 */
  resetSettle() {
    this.settled = false
  }

  /** 拖著一顆棋子：跟著手指（棋盤表面上的 css px） */
  hold(id: string, px: number | null, py = 0) {
    const l = this.live.get(id)
    if (!l) return
    this.wake()
    if (px === null) {
      // 放手：照原本的位置滑回去（真的走了的話，換場景時會改成滑到新的位置）
      if (l.held) {
        l.held = null
        const from = l.obj.position.clone()
        l.anim = { kind: 'move', t0: now(), ms: 260, from, to: l.pos.clone(), arc: 0 }
      }
      return
    }
    l.anim = null
    l.held = this.world(px, py, this.top)
  }

  private syncBars(list: Bar[]) {
    const seen = new Set<string>()
    for (const b of list) {
      seen.add(b.id)
      const key = `${b.color}|${b.ghost}|${b.bad}`
      let e = this.bars.get(b.id)
      if (e && e.key !== key) {
        this.barGroup.remove(e.obj)
        e = undefined
      }
      if (!e) {
        const obj = makeBar(b.bad ? 'var(--color-red)' : b.color)
        if (b.ghost) {
          obj.traverse((o) => {
            const m = o as THREE.Mesh
            if (m.isMesh) {
              const mm = (m.material as THREE.Material).clone()
              mm.transparent = true
              mm.opacity = 0.45
              mm.depthWrite = false
              m.material = mm
              m.castShadow = false
            }
          })
        }
        e = { obj, key, born: b.ghost || !this.settled ? 0 : now() }
        this.barGroup.add(obj)
        this.bars.set(b.id, e)
      }
      const a = this.at(b.x1, b.y1)
      const c = this.at(b.x2, b.y2)
      const len = a.distanceTo(c) + this.u(b.w)
      e.obj.position.copy(a.clone().add(c).multiplyScalar(0.5))
      e.obj.userData.baseY = e.obj.position.y
      e.obj.rotation.y = -Math.atan2(c.z - a.z, c.x - a.x)
      e.obj.userData.size = new THREE.Vector3(len, this.u(b.h), this.u(b.w))
      e.obj.scale.copy(e.obj.userData.size)
    }
    for (const [id, e] of this.bars) {
      if (!seen.has(id)) {
        this.barGroup.remove(e.obj)
        this.bars.delete(id)
      }
    }
  }

  private syncMarks(list: Mark[]) {
    for (const m of this.marks) {
      this.markGroup.remove(m.mesh)
      ;(m.mesh.material as THREE.Material).dispose()
      for (const c of m.mesh.children) ((c as THREE.Mesh).material as THREE.Material).dispose()
    }
    this.marks = []
    list.forEach((k, i) => {
      const mesh = new THREE.Mesh(markGeo(k.kind), flatMat(k.color, k.alpha ?? 1))
      mesh.rotation.x = -Math.PI / 2
      const p = this.at(k.x, k.y, this.top + this.floor + this.u(k.up ?? 0) + 0.004 + i * 0.0004)
      mesh.position.copy(p)
      const r = this.u(k.r)
      if (k.kind === 'cell') mesh.scale.set(this.u(k.w ?? k.r * 2) / 2, this.u(k.h ?? k.r * 2) / 2, 1)
      else mesh.scale.set(r, r, 1)
      mesh.renderOrder = 2
      if (k.angle !== undefined) {
        // 棋盤座標的方向換成世界座標的方向（棋盤可能轉過）
        const a = (k.angle * Math.PI) / 180
        const p2 = this.at(k.x + Math.cos(a), k.y + Math.sin(a))
        mesh.rotation.z = -Math.atan2(p2.z - p.z, p2.x - p.x)
      }
      if (k.outline) {
        // 墨黑外框（子物件，跟著一起縮放、轉）；畫在所有東西上面
        const edge = new THREE.Mesh(mesh.geometry, flatMat('var(--color-ink)', 1))
        edge.scale.set(1.2, 1.2, 1)
        edge.position.z = -0.0005
        ;(edge.material as THREE.Material).depthTest = false
        ;(mesh.material as THREE.Material).depthTest = false
        edge.renderOrder = 20 + i * 2
        mesh.renderOrder = 21 + i * 2
        mesh.add(edge)
      }
      if (k.hit) mesh.userData.hit = this.at(k.x, k.y)
      this.markGroup.add(mesh)
      this.marks.push({ mesh, pulse: !!k.pulse, base: mesh.scale.x, alpha: k.alpha ?? 1 })
    })
  }
  private syncLines(list: Scene3D['lines'] & object) {
    for (const c of [...this.lineGroup.children]) {
      this.lineGroup.remove(c)
      ;((c as THREE.Mesh).material as THREE.Material).dispose()
    }
    for (const ln of list) {
      const a = this.at(ln.x1, ln.y1, this.top + this.u(ln.up ?? 0) + 0.006)
      const b = this.at(ln.x2, ln.y2, this.top + this.u(ln.up ?? 0) + 0.006)
      const len = a.distanceTo(b)
      const m = new THREE.Mesh(markGeo('square'), flatMat(ln.color))
      m.rotation.set(-Math.PI / 2, 0, -Math.atan2(b.z - a.z, b.x - a.x))
      m.position.copy(a.clone().add(b).multiplyScalar(0.5))
      m.scale.set(len / 2, this.u(ln.w) / 2, 1)
      m.renderOrder = 3
      this.lineGroup.add(m)
    }
  }

  /** 上一步：換了才重做（新的一步倒三角從上面落下來） */
  private syncLast(list: LastMove[]) {
    // 換了一步＝重做並播落下；只是 3D 的比例變了（切 3D、全螢幕、轉橫）也要照新的比例重做，但不重播
    // （以前只看這一步有沒有變：比例變了倒三角還是舊的大小，曾經大到蓋滿整個畫面）
    const moveKey = JSON.stringify(list)
    const key = `${moveKey}|${this.boardKey}|${this.unit}`
    if (key === this.lastKey) return
    const fresh = !this.lastKey.startsWith(moveKey + '|')
    this.lastKey = key
    for (const c of [...this.lastGroup.children]) {
      this.lastGroup.remove(c)
      c.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh && m.userData.own) (m.material as THREE.Material).dispose()
      })
    }
    this.beacons = []
    // 立著的棋盤：上一步由棋盤自己畫在子上（倒三角浮在子前面會擋住）
    if (this.upright) return
    const ring = (x: number, y: number, r: number, alpha: number) => {
      const m = new THREE.Mesh(markGeo('ring'), flatMat('var(--color-yellow)', alpha))
      m.userData.own = true
      m.rotation.x = -Math.PI / 2
      m.position.copy(this.at(x, y, this.top + this.floor + 0.005))
      m.scale.set(this.u(r), this.u(r), 1)
      m.renderOrder = 2
      // 外面一圈墨黑細框，黃圈在淺色棋盤上也看得清楚
      const edge = new THREE.Mesh(markGeo('ring'), flatMat('var(--color-ink)', alpha))
      edge.userData.own = true
      edge.rotation.x = -Math.PI / 2
      edge.position.copy(m.position).y -= 0.0005
      edge.scale.set(this.u(r) * 1.07, this.u(r) * 1.07, 1)
      edge.renderOrder = 1
      this.lastGroup.add(edge, m)
    }
    for (const l of list) {
      for (const [fx, fy] of l.from ?? []) ring(fx, fy, l.r * 1.05, 0.5)
      ring(l.x, l.y, l.r * 1.22, 0.95)
      const obj = makeBeacon()
      obj.scale.setScalar(this.u(l.r) * 0.85)
      this.lastGroup.add(obj)
      this.beacons.push({ obj, x: l.x, y: l.y, r: l.r, h: l.h ?? 0, born: fresh && this.settled && !this.reduce ? now() : 0 })
    }
  }
  /** 倒三角跟著那一格的棋子（走過去、浮起來都跟著），沒有棋子就浮在 h 那麼高 */
  private stepBeacons(t: number): boolean {
    let moving = false
    for (const b of this.beacons) {
      let base = this.top + this.u(b.h)
      let atPos: THREE.Vector3 | null = null
      let cap = Infinity
      for (const l of this.live.values()) {
        if (l.piece.ghost || Math.abs(l.piece.x - b.x) > b.r * 0.5 || Math.abs(l.piece.y - b.y) > b.r * 0.5) continue
        base = l.obj.position.y + ((l.obj.userData.height as number) ?? 1) * l.obj.scale.y
        atPos = l.obj.position
        cap = l.scale * 1.1
        if (l.anim) moving = true
        break
      }
      const p = atPos ?? this.at(b.x, b.y)
      const x = b.born ? Math.min(1, (t - b.born) / 520) : 1
      if (x < 1) moving = true
      // 大小每一格照現在的比例重算（比例變了也不會卡在舊的大小），而且不會比底下那顆棋子大
      const size = Math.min(this.u(b.r) * 0.85, cap)
      const drop = (1 - easeOut(Math.max(0, x))) * size * 3.5
      b.obj.scale.setScalar(size)
      b.obj.position.set(p.x, base + size * 0.35 + drop, p.z)
    }
    return moving
  }

  private onShow = () => {
    if (!document.hidden) this.dirty = true
  }
  // ── 每一格畫面 ──
  private loop = () => {
    this.raf = 0
    if (this.stopped) return
    // 分頁在背景：先睡，回來時（visibilitychange）再叫醒
    if (document.hidden) return
    const moving = this.tick(now())
    // 省電：沒有東西在動、也不用重畫，就停掉迴圈，等下一次變化（dirty、apply、hold…）再叫醒
    if (!moving && !this._dirty) return
    this._dirty = false
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }
  /** 回傳這一格有沒有東西在動 */
  private tick(t: number): boolean {
    let moving = this.dying.length > 0
    for (const l of this.live.values()) {
      if (l.anim || l.held || l.piece.lift || l.piece.blink || Math.abs(l.lift - (l.piece.lift ?? 0) * l.scale) > 1e-4) moving = true
      this.step(l, t)
    }
    if (this.marks.some((m) => m.pulse)) moving = true
    for (const e of this.bars.values()) if (e.born && t - e.born < 560) moving = true
    this.dying = this.dying.filter((l) => {
      const a = l.anim!
      const x = Math.min(1, Math.max(0, (t - a.t0) / a.ms))
      const e = easeOut(x)
      if (a.knock) {
        // 被撞飛：先被壓一下，再往外翻滾著拋起來、落下時淡掉
        if (t < a.t0) return true
        const squash = x < 0.12 ? Math.sin((x / 0.12) * Math.PI) * 0.35 : 0
        l.obj.position.lerpVectors(a.from, a.to, x)
        l.obj.position.y += Math.sin(Math.PI * Math.min(1, x * 1.15)) * a.arc
        l.obj.rotation.set(x * 7, 0, x * 5)
        l.obj.scale.set(l.scale * (1 + squash), l.scale * (1 - squash) * (1 - 0.35 * x), l.scale * (1 + squash))
      } else if (a.rise) {
        l.obj.position.lerpVectors(a.from, a.to, easeInOut(x))
      } else {
        l.obj.position.copy(a.from).add(new THREE.Vector3(0, (a.sink ? -0.6 : 1.4) * l.scale * e, 0))
        l.obj.scale.setScalar(l.scale * (1 - 0.5 * e))
      }
      const fade = a.knock ? Math.max(0, (x - 0.55) / 0.45) : a.rise ? Math.max(0, (x - 0.5) / 0.5) : e
      l.obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) {
          if (!m.userData.fadeMat) {
            const mm = (m.material as THREE.Material).clone()
            mm.transparent = true
            m.material = mm
            m.userData.fadeMat = true
          }
          ;(m.material as THREE.Material).opacity = 1 - fade
        }
      })
      if (x >= 1) {
        this.pieceGroup.remove(l.obj)
        return false
      }
      return true
    })
    if (this.stepBeacons(t)) moving = true
    if (this.sparks.length) moving = true
    this.sparks = this.sparks.filter((sp) => this.stepSpark(sp, t))
    const pulse = 1 + Math.sin(t / 190) * 0.08
    for (const m of this.marks) {
      if (!m.pulse) continue
      m.mesh.scale.set(m.base * pulse, m.base * pulse, 1)
      ;(m.mesh.material as THREE.MeshBasicMaterial).opacity = m.alpha * (0.7 + 0.3 * Math.sin(t / 190))
    }
    for (const e of this.bars.values()) {
      if (!e.born) continue
      // 從地板（棋盤裡面）浮上來：整道牆從棋盤表面底下升起，到頂稍微衝過頭再落定
      const x = Math.min(1, (t - e.born) / 520)
      const s = e.obj.userData.size as THREE.Vector3
      const rise = x < 1 ? 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2 : 1
      e.obj.scale.copy(s)
      e.obj.position.y = (e.obj.userData.baseY as number) - s.y * (1 - rise)
    }
    return moving
  }
  private step(l: Live, t: number) {
    const target = (l.piece.lift ?? 0) * l.scale
    l.lift += (target - l.lift) * 0.2
    const bob = l.piece.lift ? Math.sin(t / 260) * l.scale * 0.12 : 0
    const blink = l.piece.blink ? 0.55 + 0.45 * Math.cos(t / 160) : 1
    if (blink !== l.fade) {
      l.fade = blink
      l.obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        if (blink < 1 && !m.userData.blinkMat) {
          m.userData.blinkMat = m.material
          const mm = (m.material as THREE.Material).clone()
          mm.transparent = true
          m.material = mm
        }
        if (m.userData.blinkMat) {
          if (blink >= 1) {
            m.material = m.userData.blinkMat
            delete m.userData.blinkMat
          } else (m.material as THREE.Material).opacity = blink
        }
      })
    }
    if (l.held) {
      l.obj.position.lerp(l.held.clone().add(new THREE.Vector3(0, l.scale * 2.2, 0)), 0.45)
      l.obj.scale.setScalar(l.scale * 1.15)
      return
    }
    const a = l.anim
    if (!a) {
      l.obj.position.set(l.pos.x, l.pos.y + l.lift + bob, l.pos.z)
      l.obj.scale.setScalar(l.scale)
      return
    }
    const x = Math.min(1, Math.max(0, (t - a.t0) / a.ms))
    if (a.kind === 'drop') {
      // 落下：從上面掉下來、碰到棋盤壓扁一下
      const e = x < 0.7 ? (x / 0.7) ** 2 : 1
      l.obj.position.lerpVectors(a.from, a.to, e)
      const squash = x > 0.7 ? Math.sin(((x - 0.7) / 0.3) * Math.PI) * 0.18 : 0
      l.obj.scale.set(l.scale * (1 + squash), l.scale * (1 - squash), l.scale * (1 + squash))
    } else if (a.kind === 'fall') {
      // 立著的棋盤：越掉越快（前 72% 掉到底），落地往上彈一點再落定
      const land = 0.72
      l.obj.position.lerpVectors(a.from, a.to, x < land ? (x / land) ** 2 : 1)
      if (x >= land) l.obj.position.z -= Math.sin(((x - land) / (1 - land)) * Math.PI) * l.scale * 0.22
      l.obj.scale.setScalar(l.scale)
    } else if (a.kind === 'move') {
      const e = easeInOut(x)
      l.obj.position.lerpVectors(a.from, a.to, e)
      l.obj.position.y += Math.sin(Math.PI * x) * a.arc + l.lift
      l.obj.scale.setScalar(l.scale)
    } else if (a.kind === 'flip') {
      const e = easeInOut(x)
      l.obj.position.lerpVectors(a.from, a.to, e)
      l.obj.position.y += Math.sin(Math.PI * x) * a.arc
      const f = l.obj.getObjectByName('flipper')
      if (f) f.rotation.x = Math.PI * e
      else {
        if (x >= 0.5 && a.mid) {
          const m = a.mid
          a.mid = undefined
          m()
          l.obj.position.copy(l.obj.position)
        }
        l.obj.rotation.x = x < 0.5 ? Math.PI * e : Math.PI * (e - 1)
        l.obj.scale.setScalar(l.scale)
      }
    }
    if (x >= 1) {
      l.anim = null
      l.obj.rotation.x = 0
      a.done?.()
    }
  }

  /** 一次吃子的火花：一圈黃色、朱紅、墨黑的小碎片往外噴、受重力掉下來；地上一圈衝擊波往外擴散淡掉 */
  private stepSpark(sp: (typeof this.sparks)[number], t: number): boolean {
    if (t < sp.t0) return true
    const k = (t - sp.t0) / 700
    if (!sp.obj) {
      const g = new THREE.Group()
      const parts: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3 }[] = []
      const colors = ['var(--color-yellow)', 'var(--color-yellow)', 'var(--color-red)', 'var(--color-ink)']
      const geo = new THREE.BoxGeometry(1, 1, 1)
      for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(geo, flatMat(colors[i % colors.length]))
        const s = sp.scale * (0.14 + Math.random() * 0.16)
        m.scale.set(s, s * 0.5, s)
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3
        const sp0 = sp.scale * (4 + Math.random() * 3)
        parts.push({ m, v: new THREE.Vector3(Math.cos(a) * sp0, sp.scale * (5 + Math.random() * 4), Math.sin(a) * sp0), r: new THREE.Vector3(Math.random() * 9, Math.random() * 9, 0) })
        g.add(m)
      }
      const ring = new THREE.Mesh(markGeo('ring'), flatMat('var(--color-yellow)', 0.9))
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.01
      g.add(ring)
      g.position.copy(sp.pos)
      this.scene.add(g)
      sp.obj = g
      sp.parts = parts
      sp.ring = ring
    }
    const tt = Math.min(1, k) * 0.7
    for (const p of sp.parts!) {
      p.m.position.set(p.v.x * tt, Math.max(0, p.v.y * tt - sp.scale * 18 * tt * tt), p.v.z * tt)
      p.m.rotation.set(p.r.x * tt, p.r.y * tt, 0)
      ;(p.m.material as THREE.MeshBasicMaterial).opacity = 1 - k
    }
    const r = sp.scale * (1 + 2.6 * easeOut(Math.min(1, k * 1.4)))
    sp.ring!.scale.set(r, r, 1)
    ;(sp.ring!.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.max(0, 1 - k * 1.4)
    if (k >= 1) {
      this.scene.remove(sp.obj!)
      sp.obj!.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose?.())
      return false
    }
    return true
  }

  /** 棋盤座標的點現在在畫布上的哪裡（css px，棋盤表面上；h＝離表面多高） */
  screenOf(px: number, py: number, h = 0): [number, number] {
    return this.project(this.world(px, py, this.top + h))
  }
}
