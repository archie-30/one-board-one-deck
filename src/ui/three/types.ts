// 3D 棋盤的「場景描述」：每個棋盤元件照自己的狀態說出棋盤長什麼樣、哪裡有什麼棋子、哪裡要亮提示。
// 座標一律用棋盤元件自己的座標（SVG 棋盤＝SVG 的單位；HTML 棋盤＝離棋盤左上角幾 px），3D 這邊再換成世界座標。
// 3D 畫面只照這份描述畫：規則、點擊、拖曳全部還是原本的 2D 棋盤在處理（3D 時藏在底下，點擊換算後轉給它）。

/** 棋子的樣子（同一個 key 的棋子可以從一格移到另一格＝移動動畫；key 不同就是換了一顆） */
export type Look =
  /** 圍棋／五子棋的棋石（兩面微凸） */
  | { k: 'stone'; black: boolean }
  /** 黑白棋：一面黑一面白，翻面有動畫 */
  | { k: 'flip'; black: boolean }
  /**
   * 圓餅狀的棋子（象棋、暗棋、西洋跳棋、海克斯、九子棋）：top 頂面顏色、side 側面顏色、h 厚度（半徑的幾倍）；
   * 頂面可以有一圈 ring、一個字 text（textColor）、皇冠 crown、一圈虛線 dash
   */
  | { k: 'disc'; top: string; side: string; h?: number; ring?: string; text?: string; textColor?: string; crown?: boolean; dash?: string; stack?: number }
  /** 西洋棋：立起來的棋子（車馬象后王兵）；face 1＝馬頭朝畫面上方、-1＝朝下方 */
  | { k: 'chess'; kind: 'K' | 'Q' | 'R' | 'B' | 'N' | 'P'; light: boolean; face: 1 | -1 }
  /** 將棋的駒：五角形的木片，頂面寫字；face 1＝尖端朝畫面上方、-1＝朝下方；size＝大小（玉 1、步 0.84） */
  | { k: 'koma'; text: string; color: string; face: 1 | -1; size?: number }
  /** 彈珠／圓珠 */
  | { k: 'ball'; color: string }
  /** 西洋跳棋：邊緣有一圈刻紋、頂面一圈圈凸起的圓餅；王是兩顆疊起來、頂上一頂立體的皇冠 */
  | { k: 'checker'; color: string; side: string; king?: boolean }
  /** 星形跳棋（跳棋）：圓錐身體＋圓球頭的棋子 */
  | { k: 'starpeg'; color: string }
  /** 孔明棋：插在孔裡的木頭棋釘（細脖子＋圓圓的蘑菇頭） */
  | { k: 'peg'; color: string }
  /** 步步為營的棋子：底座＋圓柱＋圓頭 */
  | { k: 'pawn'; color: string }
  /** 點格棋的點：小柱子 */
  | { k: 'post' }

export interface Piece {
  /** 穩定的編號（通常是格子；有自己編號的棋子用棋子編號） */
  id: string
  x: number
  y: number
  /** 半徑（棋盤座標單位）；方塊用 look 的 w、d */
  r: number
  look: Look
  /** 浮起來多高（半徑的幾倍；選起來、教學要你動的） */
  lift?: number
  /** 一閃一閃（能被拿走的子） */
  blink?: boolean
  /** 淡淡的（預覽、拖著時原位的影子） */
  ghost?: boolean
  /** 等多久才播動畫（毫秒；黑白棋一顆顆翻面） */
  delay?: number
  /** 被吃掉時要怎麼消失：up 往上飄（預設）、sink 往下沉 */
  gone?: 'up' | 'sink'
  /** 這顆棋子是從哪一顆（id）走過來的（上一步的起點）；沒給就照距離猜最近的同樣棋子 */
  from?: string
  /** 吃子特效：這顆棋子走過來時，這一步被吃掉的棋子被撞飛＋火花（象棋、西洋棋） */
  hit?: boolean
}

/** 立在棋盤上的長條：點格棋畫好的線、步步為營的牆 */
export interface Bar {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  /** 寬（棋盤座標單位） */
  w: number
  /** 高（棋盤座標單位） */
  h: number
  color: string
  ghost?: boolean
  /** 不能放（預覽是紅色） */
  bad?: boolean
}

/** 貼在棋盤表面的記號：能走的點、選取框、上一手、教學提示、預覽 */
export interface Mark {
  x: number
  y: number
  r: number
  kind: 'dot' | 'ring' | 'square' | 'fill' | 'cell' | 'arrow'
  color: string
  /** 輕輕放大縮小（呼吸） */
  pulse?: boolean
  /** 不透明度 */
  alpha?: number
  /** 方塊的寬高（kind 'cell'） */
  w?: number
  h?: number
  /** 離棋盤表面多高（棋盤座標單位；放在棋子頂上的記號，例如上一手） */
  up?: number
  /** 箭頭指向（度，棋盤座標：0＝往右、90＝往下） */
  angle?: number
  /** 加一圈墨黑外框，而且畫在所有東西上面（不會被棋子擋住） */
  outline?: boolean
  /** 點得到：3D 時點這個記號＝點 2D 棋盤上 (x, y) 那一點（浮起來的箭頭不會點偏） */
  hit?: boolean
}

/** 貼在棋盤表面的線（五子棋的連五、九子棋剛成三） */
export interface Line {
  x1: number
  y1: number
  x2: number
  y2: number
  w: number
  color: string
  /** 離棋盤表面多高 */
  up?: number
}

export interface BoardLook {
  /** 棋盤的外形（多邊形，棋盤座標）；沒給就用 rect */
  outline?: [number, number][]
  /** 長方形棋盤：[x, y, 寬, 高]、圓角 */
  rect?: [number, number, number, number]
  round?: number
  /** 棋盤多厚（棋盤座標單位） */
  thick: number
  /** 棋盤側面顏色 */
  side?: string
  /** 畫棋盤表面（ctx 已經換成棋盤座標；k＝每單位幾個像素，線條粗細可以照它調） */
  paint: (ctx: CanvasRenderingContext2D, k: number) => void
  /** 表面要重畫的時機（例如點格棋圍到的格子塗色）：內容一變就重畫 */
  key?: string
  /** 表面的材質：木頭紋路 wood、紙 paper（預設 paper） */
  grain?: 'wood' | 'paper' | 'none'
  /**
   * 棋盤表面微微凸起的東西（細緻的高低起伏）：線、邊框、凸起的格子、立體的邊牆。
   * 一段從 (x1, y1) 到 (x2, y2)、寬 w、高 h 的長條（棋盤座標）；edge＝加墨黑外框（像牆）
   */
  ridges?: { x1: number; y1: number; x2: number; y2: number; w: number; h: number; color: string; edge?: boolean }[]
  /**
   * 一整道連續的立體邊牆（沿著折線 pts 走，寬 w、高 h，墨黑外框）：整條做成一塊實心，
   * 轉角不會像一段段方塊那樣互相穿模（海克斯的四邊）
   */
  walls?: { pts: [number, number][]; w: number; h: number; color: string }[]
  /** 棋子、記號站的高度（棋盤座標單位）：格子凸起來的棋盤（步步為營）棋子要站在格子上，不然會陷進去 */
  floor?: number
  /** 微微凸起的多邊形（棋盤座標的頂點、高 h）：例如步步為營四人時角落那格斜切一半兩種顏色 */
  prisms?: { pts: [number, number][]; h: number; color: string }[]
  /**
   * 立著的棋盤（四子棋）：前後兩片挖了圓洞的板子（每片厚 panel），中間是縫（子放在縫裡：floor 給負的）；
   * holes＝洞的中心、r＝洞的半徑；tray＝底座多高、base＝底座顏色（棋盤座標單位）。
   * 3D 時整個棋盤立起來面對相機，新的子從上面的開口掉下去
   */
  upright?: { holes: [number, number][]; r: number; panel: number; tray?: number; base?: string }
}

/**
 * 上一步動了什麼（3D 一定看得到）：落點的棋子頂上浮一個朱紅倒三角＋地上一圈黃圈，從哪來的地方地上淡淡一圈。
 * r＝那顆棋子的半徑；h＝沒有棋子時（線、牆）倒三角浮在多高（棋盤座標單位）
 */
export interface LastMove {
  x: number
  y: number
  r: number
  h?: number
  from?: [number, number][]
}

export interface Scene3D {
  /** 棋盤元件的最外層元素（座標換算用） */
  space: Element | null | undefined
  /** HTML 棋盤：把棋盤內框當成幾 × 幾個單位（例如 8 × 4 格）；SVG 棋盤不用給（用 SVG 自己的座標） */
  units?: [number, number]
  board: BoardLook
  pieces: Piece[]
  bars?: Bar[]
  marks?: Mark[]
  lines?: Line[]
  /** 上一步（可以好幾處：角力棋一次動好幾顆） */
  last?: LastMove[]
}
