<script setup lang="ts">
// 牌背（SVG 座標 70×100，畫在 Card.vue 的 <g> 裡）：classic 是原本的鈷藍網點，其他 14 種用轉蛋抽。
// v1.2.0（使用者嫌太花）：加 5 款樸素的（墨色、米白、朱紅、糖果條紋、對角）；有幾款閃亮的多畫一些花紋（up()）：
//   樸素的閃亮多一層細紋或角花；青海波、落日、星座、葉影普通的比較簡單，閃亮才有雲、鳥、星座連線、小屋、果子。
// v1.1.13 重畫（使用者嫌「中間一個東西＋旁邊花紋」很無趣）：每一款都是整張的插畫或滿版圖樣——
//   青海波（日出海浪）、落日（夕陽海面）、星座（夜空、星座連線、山丘）、包浩斯（12 格幾何）、格紋（蘇格蘭格子）、
//   派對（孟菲斯風的散落圖形）、金扇（裝飾藝術的上下金扇）、葉影（滿版葉子）、風車（拼布風車）。
// 閃亮（tier 2）：外圈一道金框、兩個角落小亮點，牌飛出去時一道淡淡的光掃過去（cb-sheen，cardStage 的 move 叫它動；
// 不常駐、不閃爍，免得光害）。
import { onMounted, ref, useId } from 'vue'
import { shineBack } from './cardShine'

const props = withDefaults(defineProps<{ id?: string; tier?: number }>(), { id: 'classic', tier: 1 })
const uid = useId()
const p = (n: string) => `${n}${uid}`
const sheen = ref<SVGElement>()
// 一出現（發牌、換牌背）就掃一次光
onMounted(() => shineBack(sheen.value, Math.random() * 300))

const f = (n: number) => +n.toFixed(2)
/** 閃亮：有幾款會多畫一些花紋（v1.2.0 使用者要的） */
const up = () => props.tier >= 2

// ── 青海波：一片扇形（同心圓）；圖樣裡由上往下畫，下面的蓋住上面的 ──
const SR = 7
const seigaihaTile = [
  [7, -3.5],
  [0, 0],
  [14, 0],
  [7, 3.5],
  [0, 7],
  [14, 7],
  [7, 10.5],
]
const WAVE_TOP = 46
const waveTop = [0, 14, 28, 42, 56, 70]
const half = (cx: number, cy: number, r: number) => `M${f(cx - r)} ${cy}A${f(r)} ${f(r)} 0 0 1 ${f(cx + r)} ${cy}Z`

// ── 星座：固定位置的小星星（簡單的亂數，每次都一樣） ──
const STARS: [number, number, number][] = (() => {
  let s = 7
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280
  return Array.from({ length: 30 }, () => [f(3 + r() * 64), f(3 + r() * 78), f(0.35 + r() * 0.6)])
})()
const DIPPER = [
  [9, 22],
  [16, 19],
  [23, 22],
  [29, 27],
  [31, 36],
  [41, 35],
  [40, 26],
]
const DIPPER_LINES = [0, 1, 2, 3, 4, 5, 6, 3]
const CASS = [
  [34, 58],
  [41, 66],
  [48, 61],
  [55, 69],
  [62, 63],
]
const spark = (cx: number, cy: number, r: number) =>
  `M${cx} ${f(cy - r)}L${f(cx + r * 0.28)} ${f(cy - r * 0.28)}L${f(cx + r)} ${cy}L${f(cx + r * 0.28)} ${f(cy + r * 0.28)}L${cx} ${f(cy + r)}L${f(cx - r * 0.28)} ${f(cy + r * 0.28)}L${f(cx - r)} ${cy}L${f(cx - r * 0.28)} ${f(cy - r * 0.28)}Z`

// ── 包浩斯：3 × 4 格，每格一個底色＋一個幾何形 ──
const BW = 70 / 3
const BH = 25
type Shape = 'q0' | 'q1' | 'q2' | 'q3' | 'circ' | 'ring' | 'halfT' | 'halfL' | 'tri' | 'bars'
const BAUHAUS: [string, string, Shape][] = [
  ['var(--color-blue)', 'var(--color-card)', 'q3'],
  ['var(--color-yellow)', 'var(--color-ink)', 'circ'],
  ['var(--color-red)', 'var(--color-card)', 'halfT'],
  ['var(--color-card)', 'var(--color-red)', 'tri'],
  ['var(--color-ink)', 'var(--color-yellow)', 'q1'],
  ['var(--color-blue)', 'var(--color-card)', 'bars'],
  ['var(--color-yellow)', 'var(--color-blue)', 'halfL'],
  ['var(--color-red)', 'var(--color-card)', 'ring'],
  ['var(--color-card)', 'var(--color-ink)', 'q2'],
  ['var(--color-ink)', 'var(--color-red)', 'circ'],
  ['var(--color-card)', 'var(--color-blue)', 'q0'],
  ['var(--color-yellow)', 'var(--color-red)', 'tri'],
]
function bauhausD(i: number, s: Shape): { d: string; ring?: boolean } {
  const x = (i % 3) * BW
  const y = Math.floor(i / 3) * BH
  const cx = x + BW / 2
  const cy = y + BH / 2
  if (s[0] === 'q') {
    const k = +s[1]
    const corner = [
      [x, y],
      [x + BW, y],
      [x + BW, y + BH],
      [x, y + BH],
    ][k]
    const R = f(BW - 1)
    const a0 = (k * Math.PI) / 2
    const a1 = a0 + Math.PI / 2
    return { d: `M${f(corner[0])} ${f(corner[1])}L${f(corner[0] + Math.cos(a0) * R)} ${f(corner[1] + Math.sin(a0) * R)}A${R} ${R} 0 0 1 ${f(corner[0] + Math.cos(a1) * R)} ${f(corner[1] + Math.sin(a1) * R)}Z` }
  }
  if (s === 'circ') return { d: `M${f(cx - 7.5)} ${f(cy)}a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0Z` }
  if (s === 'ring') return { d: `M${f(cx - 7)} ${f(cy)}a7 7 0 1 0 14 0a7 7 0 1 0 -14 0Z`, ring: true }
  if (s === 'halfT') return { d: `M${f(cx - 10)} ${f(y)}A10 10 0 0 0 ${f(cx + 10)} ${f(y)}Z` }
  if (s === 'halfL') return { d: `M${f(x)} ${f(cy - 10)}A10 10 0 0 1 ${f(x)} ${f(cy + 10)}Z` }
  if (s === 'tri') return { d: `M${f(x + 3.5)} ${f(y + BH - 4)}L${f(cx)} ${f(y + 4)}L${f(x + BW - 3.5)} ${f(y + BH - 4)}Z` }
  return { d: [0, 1, 2].map((j) => `M${f(x + 4)} ${f(y + 6 + j * 5.5)}h${f(BW - 8)}v3h${f(-(BW - 8))}Z`).join('') }
}
const BAUHAUS_SHAPES = BAUHAUS.map(([bg, fg, s], i) => ({ bg, fg, x: f((i % 3) * BW), y: Math.floor(i / 3) * BH, ...bauhausD(i, s) }))

// ── 金扇：上下各一把扇子 ──
const FAN_RAYS = Array.from({ length: 11 }, (_, i) => Math.PI + ((i + 1) * Math.PI) / 12)
const fanWedges = Array.from({ length: 12 }, (_, i) => i).filter((i) => i % 2 === 0)
const wedge = (i: number) => {
  const a0 = Math.PI + (i * Math.PI) / 12
  const a1 = a0 + Math.PI / 12
  const R = 30
  return `M35 96L${f(35 + Math.cos(a0) * R)} ${f(96 + Math.sin(a0) * R)}A${R} ${R} 0 0 1 ${f(35 + Math.cos(a1) * R)} ${f(96 + Math.sin(a1) * R)}Z`
}
const ray = (a: number) => `M${f(35 + Math.cos(a) * 6)} ${f(96 + Math.sin(a) * 6)}L${f(35 + Math.cos(a) * 30)} ${f(96 + Math.sin(a) * 30)}`
const DIAMONDS = [9, 17, 25, 35, 45, 53, 61]
/** 米白的角花：四個角的位置、轉幾度 */
const CORNERS: [number, number, number][] = [
  [8.5, 8.5, 0],
  [61.5, 8.5, 90],
  [61.5, 91.5, 180],
  [8.5, 91.5, 270],
]

// ── 葉影：一片葉子（長 24），照位置、角度、大小擺滿 ──
const LEAF = 'M0 0C5 -7.5 16 -8.5 24 0C16 8.5 5 7.5 0 0Z'
const LEAF_DARK = '#13703d'
const LEAF_LIGHT = '#6fcf8f'
const LEAVES: [number, number, number, number, string][] = [
  [-6, 10, 18, 1.3, LEAF_LIGHT],
  [28, 6, 160, 1.15, LEAF_DARK],
  [36, 16, -28, 1.45, LEAF_LIGHT],
  [4, 33, -18, 1.5, LEAF_DARK],
  [66, 40, 196, 1.3, 'var(--color-card)'],
  [26, 44, 58, 1.1, LEAF_LIGHT],
  [-4, 58, 8, 1.4, LEAF_LIGHT],
  [38, 60, -42, 1.5, LEAF_DARK],
  [34, 70, 116, 1.25, 'var(--color-card)'],
  [48, 78, 28, 1.2, LEAF_LIGHT],
  [2, 86, -32, 1.4, LEAF_DARK],
  [52, 98, 196, 1.35, LEAF_LIGHT],
  [70, 96, -128, 1.1, LEAF_DARK],
]
const BERRIES = [
  [21, 26],
  [24.5, 29],
  [53, 52],
  [14, 76],
  [17.5, 79],
  [60, 18],
]

// ── 風車：一格 20 × 20 一個風車，4 格 4 種顏色 ──
const PIN: [number, number, string][] = [
  [0, 0, 'var(--color-red)'],
  [20, 0, 'var(--color-blue)'],
  [0, 20, 'var(--color-yellow)'],
  [20, 20, 'var(--color-green)'],
]
const pinwheel = (x: number, y: number) => {
  const h = 10
  const c = [x + h, y + h]
  const blades = [
    [x + h, y, x, y],
    [x + 20, y + h, x + 20, y],
    [x + h, y + 20, x + 20, y + 20],
    [x, y + h, x, y + 20],
  ]
  return blades.map(([ax, ay, bx, by]) => `M${c[0]} ${c[1]}L${ax} ${ay}L${bx} ${by}Z`).join('')
}
</script>

<template>
  <g class="cback" :data-back="props.id">
    <defs>
      <clipPath :id="p('c')"><rect x="0" y="0" width="70" height="100" rx="6" /></clipPath>
      <pattern v-if="props.id === 'waves'" :id="p('sg')" x="0" :y="WAVE_TOP" width="14" height="7" patternUnits="userSpaceOnUse">
        <g v-for="(c, i) in seigaihaTile" :key="i">
          <circle :cx="c[0]" :cy="c[1]" :r="SR" fill="var(--color-blue)" stroke="var(--color-card)" stroke-width=".7" />
          <circle :cx="c[0]" :cy="c[1]" :r="SR * 0.72" fill="none" stroke="var(--color-card)" stroke-width=".7" />
          <circle :cx="c[0]" :cy="c[1]" :r="SR * 0.44" fill="none" stroke="var(--color-card)" stroke-width=".7" />
          <circle :cx="c[0]" :cy="c[1]" :r="SR * 0.17" fill="var(--color-card)" />
        </g>
      </pattern>
      <linearGradient v-else-if="props.id === 'night'" :id="p('sky')" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0d0f2a" />
        <stop offset=".75" stop-color="#1f2f9a" />
        <stop offset="1" stop-color="#2340d9" />
      </linearGradient>
      <pattern v-else-if="props.id === 'tartan'" :id="p('tt')" width="24" height="24" patternUnits="userSpaceOnUse">
        <rect width="24" height="24" fill="var(--color-red)" />
        <rect width="24" height="8" fill="var(--color-ink)" opacity=".38" />
        <rect width="8" height="24" fill="var(--color-ink)" opacity=".38" />
        <rect y="14" width="24" height="3" fill="var(--color-ink)" opacity=".28" />
        <rect x="14" width="3" height="24" fill="var(--color-ink)" opacity=".28" />
        <rect y="11" width="24" height="1" fill="var(--color-yellow)" opacity=".9" />
        <rect x="11" width="1" height="24" fill="var(--color-yellow)" opacity=".9" />
        <rect y="20.5" width="24" height=".6" fill="var(--color-card)" opacity=".7" />
        <rect x="20.5" width=".6" height="24" fill="var(--color-card)" opacity=".7" />
      </pattern>
      <pattern v-else-if="props.id === 'pinwheel'" :id="p('pw')" x="-5" y="-10" width="40" height="40" patternUnits="userSpaceOnUse">
        <rect width="40" height="40" fill="var(--color-card)" />
        <path v-for="(q, i) in PIN" :key="i" :d="pinwheel(q[0], q[1])" :fill="q[2]" stroke="var(--color-ink)" stroke-width=".9" stroke-linejoin="round" />
      </pattern>
      <pattern v-else :id="p('dots')" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2.5" cy="2.5" r="0.9" fill="rgb(251 248 241 / .35)" />
      </pattern>
      <pattern v-if="props.id === 'ink'" :id="p('asa')" width="10" height="17.32" patternUnits="userSpaceOnUse">
        <path d="M0 0L10 17.32M10 0L0 17.32M5 0V17.32M0 8.66H10M0 0L5 8.66L10 0M0 17.32L5 8.66L10 17.32" fill="none" stroke="var(--color-card)" stroke-width=".3" opacity=".28" />
      </pattern>
      <pattern v-if="props.id === 'paper'" :id="p('hatch')" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V3.2" stroke="var(--color-red)" stroke-width=".35" opacity=".16" />
      </pattern>
      <pattern v-if="props.id === 'crimson'" :id="p('pin')" width="4" height="10" patternUnits="userSpaceOnUse">
        <path d="M2 0V10" stroke="var(--color-ink)" stroke-width=".5" opacity=".16" />
      </pattern>
      <pattern v-if="props.id === 'crimson'" :id="p('lat')" width="10" height="10" patternUnits="userSpaceOnUse" x="0" y="0">
        <path d="M5 0L10 5L5 10L0 5Z" fill="none" stroke="var(--color-card)" stroke-width=".45" opacity=".55" />
        <circle cx="5" cy="5" r=".7" fill="var(--color-card)" opacity=".7" />
      </pattern>
      <linearGradient :id="p('sh')" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0" />
        <stop offset=".5" stop-color="#fff" stop-opacity=".55" />
        <stop offset="1" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
    </defs>

    <g :clip-path="`url(#${p('c')})`">
      <!-- 青海波：天空、紅日從海浪後面升起（閃亮多幾道雲） -->
      <template v-if="props.id === 'waves'">
        <rect width="70" height="100" fill="var(--color-card)" />
        <circle cx="47" cy="38" r="13" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="1.4" />
        <path v-if="up()" d="M6 22h20M12 28h12M40 14h18M46 19.5h9" stroke="var(--color-blue)" stroke-width="2" stroke-linecap="round" />
        <rect x="0" :y="WAVE_TOP" width="70" :height="100 - WAVE_TOP" :fill="`url(#${p('sg')})`" />
        <g v-for="x in waveTop" :key="x">
          <path :d="half(x, WAVE_TOP, SR)" fill="var(--color-blue)" stroke="var(--color-card)" stroke-width=".7" />
          <path :d="half(x, WAVE_TOP, SR * 0.72)" fill="none" stroke="var(--color-card)" stroke-width=".7" />
          <path :d="half(x, WAVE_TOP, SR * 0.44)" fill="none" stroke="var(--color-card)" stroke-width=".7" />
          <path :d="half(x, WAVE_TOP, SR * 0.17)" fill="var(--color-card)" />
        </g>
      </template>

      <!-- 墨色：墨黑底＋米白細雙框（樸素）；閃亮多一層淡淡的麻葉紋 -->
      <template v-else-if="props.id === 'ink'">
        <rect width="70" height="100" fill="var(--color-ink)" />
        <rect v-if="up()" x="7" y="7" width="56" height="86" :fill="`url(#${p('asa')})`" />
        <rect x="5" y="5" width="60" height="90" rx="2.5" fill="none" stroke="var(--color-card)" stroke-width="1.1" />
        <rect x="7" y="7" width="56" height="86" rx="1.5" fill="none" stroke="var(--color-card)" stroke-width=".4" opacity=".7" />
        <rect x="55" y="83" width="6" height="6" fill="var(--color-red)" />
      </template>

      <!-- 米白：紙色底、朱紅細框、很淡的斜紋（樸素）；閃亮四角加角花 -->
      <template v-else-if="props.id === 'paper'">
        <rect width="70" height="100" fill="var(--color-card)" />
        <rect x="6" y="6" width="58" height="88" :fill="`url(#${p('hatch')})`" />
        <rect x="4.5" y="4.5" width="61" height="91" rx="2.5" fill="none" stroke="var(--color-red)" stroke-width="1.3" />
        <rect x="6.6" y="6.6" width="56.8" height="86.8" rx="1.5" fill="none" stroke="var(--color-red)" stroke-width=".45" />
        <g v-if="up()" fill="none" stroke="var(--color-red)" stroke-width=".9" stroke-linecap="round">
          <path v-for="c in CORNERS" :key="c.join()" :transform="`translate(${c[0]} ${c[1]}) rotate(${c[2]})`" d="M0 9V3Q0 0 3 0H9M3 6.5Q3 3 6.5 3M2.5 11.5h0M11.5 2.5h0" />
        </g>
      </template>

      <!-- 朱紅：紅底、暗一點的細直紋、米白細框（樸素）；閃亮換成米白的小菱格 -->
      <template v-else-if="props.id === 'crimson'">
        <rect width="70" height="100" fill="var(--color-red)" />
        <rect width="70" height="100" :fill="`url(#${p(up() ? 'lat' : 'pin')})`" />
        <rect x="5" y="5" width="60" height="90" rx="2.5" fill="none" stroke="var(--color-card)" stroke-width="1" />
      </template>

      <!-- 糖果條紋：米白、鈷藍寬條紋（樸素）；閃亮中間多一條朱紅細線 -->
      <template v-else-if="props.id === 'candy'">
        <rect width="70" height="100" fill="var(--color-card)" />
        <rect v-for="i in 5" :key="i" :x="(i - 1) * 14 + 3.5" y="0" width="7" height="100" fill="var(--color-blue)" />
        <template v-if="up()">
          <rect v-for="i in 5" :key="'r' + i" :x="(i - 1) * 14 + 12.2" y="0" width="1.6" height="100" fill="var(--color-red)" />
        </template>
      </template>

      <!-- 對角：斜切成鈷藍、亮黃兩半（樸素）；閃亮兩半各加平行細線 -->
      <template v-else-if="props.id === 'diag'">
        <rect width="70" height="100" fill="var(--color-yellow)" />
        <path d="M0 0H70L0 100Z" fill="var(--color-blue)" />
        <g v-if="up()" stroke-width=".7" stroke-linecap="round">
          <path v-for="i in 6" :key="'a' + i" :d="`M0 ${100 - i * 13}L${f(70 - i * 9.1)} 0`" stroke="var(--color-card)" opacity=".5" />
          <path v-for="i in 6" :key="'b' + i" :d="`M${f(i * 9.1)} 100L70 ${i * 13}`" stroke="var(--color-ink)" opacity=".35" />
        </g>
        <path d="M70 0L0 100" stroke="var(--color-ink)" stroke-width="1.4" />
      </template>

      <!-- 落日：黃色天空、有橫切的紅太陽、藍色海面上的倒影 -->
      <template v-else-if="props.id === 'sun'">
        <rect width="70" height="100" fill="var(--color-yellow)" />
        <circle cx="35" cy="58" r="21" fill="var(--color-red)" />
        <rect y="49.5" width="70" height="1.1" fill="var(--color-yellow)" />
        <rect y="54" width="70" height="1.6" fill="var(--color-yellow)" />
        <rect y="58.4" width="70" height="2.1" fill="var(--color-yellow)" />
        <rect y="62.6" width="70" height="2.6" fill="var(--color-yellow)" />
        <template v-if="up()">
          <rect x="6" y="34" width="20" height="4.4" rx="2.2" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="1" />
          <rect x="42" y="16" width="22" height="4.4" rx="2.2" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="1" />
          <path d="M11 20q2.5-2.6 5 0q2.5-2.6 5 0M45 30q1.8-2 3.6 0q1.8-2 3.6 0" fill="none" stroke="var(--color-ink)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
        </template>
        <rect y="66" width="70" height="34" fill="var(--color-blue)" />
        <path d="M0 66h70" stroke="var(--color-ink)" stroke-width="1.2" />
        <rect x="20" y="70" width="30" height="2.2" rx="1.1" fill="var(--color-red)" />
        <rect x="24" y="75" width="22" height="2.2" rx="1.1" fill="var(--color-red)" />
        <rect x="27.5" y="80" width="15" height="2.2" rx="1.1" fill="var(--color-red)" />
        <rect x="30.5" y="85" width="9" height="2.2" rx="1.1" fill="var(--color-red)" />
        <rect x="33" y="90" width="4" height="2.2" rx="1.1" fill="var(--color-red)" />
        <path v-if="up()" d="M5 74h8M8 82h6M56 72h9M52 88h8M6 93h5" stroke="var(--color-card)" stroke-width="1.1" stroke-linecap="round" opacity=".7" />
      </template>

      <!-- 星座：夜空、北斗七星和仙后座、彎月、山丘上的小屋 -->
      <template v-else-if="props.id === 'night'">
        <rect width="70" height="100" :fill="`url(#${p('sky')})`" />
        <circle v-for="(s, i) in STARS" :key="i" :cx="s[0]" :cy="s[1]" :r="s[2]" fill="var(--color-card)" :opacity="0.5 + s[2] * 0.5" />
        <template v-if="up()">
        <polyline :points="DIPPER_LINES.map((i) => DIPPER[i].join(',')).join(' ')" fill="none" stroke="#c9d3ff" stroke-width=".55" opacity=".7" />
        <polyline :points="CASS.map((c) => c.join(',')).join(' ')" fill="none" stroke="#c9d3ff" stroke-width=".55" opacity=".7" />
        <path v-for="(s, i) in [...DIPPER, ...CASS]" :key="'k' + i" :d="spark(s[0], s[1], i === 0 || i === 9 ? 2.8 : 2)" fill="var(--color-yellow)" />
        </template>
        <path d="M56 7A7 7 0 0 0 56 21A8.06 8.06 0 0 1 56 7Z" fill="var(--color-yellow)" />
        <path d="M0 90Q14 80 30 88T70 84V100H0Z" fill="var(--color-ink)" />
        <template v-if="up()">
          <path d="M46 86.5l4-3.5 4 3.5v5h-8z" fill="var(--color-ink)" stroke="#2a2f5a" stroke-width=".6" />
          <rect x="48.8" y="88" width="2.4" height="2.2" fill="var(--color-yellow)" />
        </template>
      </template>

      <!-- 包浩斯：12 格幾何 -->
      <template v-else-if="props.id === 'bauhaus'">
        <g v-for="(c, i) in BAUHAUS_SHAPES" :key="i">
          <rect :x="c.x" :y="c.y" :width="BW + 0.2" :height="BH" :fill="c.bg" />
          <path :d="c.d" :fill="c.ring ? 'none' : c.fg" :stroke="c.ring ? c.fg : 'none'" :stroke-width="c.ring ? 3.4 : 0" />
        </g>
        <path :d="`M${f(BW)} 0V100M${f(BW * 2)} 0V100M0 25H70M0 50H70M0 75H70`" stroke="var(--color-ink)" stroke-width="1.3" />
      </template>

      <!-- 格紋：蘇格蘭格子＋米白細內框 -->
      <template v-else-if="props.id === 'tartan'">
        <rect width="70" height="100" :fill="`url(#${p('tt')})`" />
        <rect x="4.5" y="4.5" width="61" height="91" rx="3" fill="none" stroke="var(--color-card)" stroke-width="1" opacity=".85" />
      </template>

      <!-- 派對：孟菲斯風，散落的幾何圖形 -->
      <template v-else-if="props.id === 'memphis'">
        <rect width="70" height="100" fill="var(--color-card)" />
        <circle cx="66" cy="6" r="17" fill="var(--color-blue)" stroke="var(--color-ink)" stroke-width="1.4" />
        <circle cx="2" cy="97" r="16" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="1.4" />
        <circle cx="13" cy="31" r="6.5" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="1.3" />
        <polyline points="5,13 9,9 13,13 17,9 21,13 25,9 29,13" fill="none" stroke="var(--color-ink)" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
        <polyline points="38,90 42,86 46,90 50,86 54,90 58,86 62,90" fill="none" stroke="var(--color-red)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
        <path d="M37 31q3-5 6 0t6 0t6 0" fill="none" stroke="var(--color-green)" stroke-width="2.2" stroke-linecap="round" />
        <polygon points="27,52 33,42 39,52" fill="none" stroke="var(--color-red)" stroke-width="1.8" stroke-linejoin="round" />
        <polygon points="51,60 59,55 60,65" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="1.2" stroke-linejoin="round" />
        <g fill="var(--color-ink)">
          <circle v-for="n in 9" :key="'d' + n" :cx="50 + ((n - 1) % 3) * 3.6" :cy="70 + Math.floor((n - 1) / 3) * 3.6" r=".9" />
        </g>
        <g fill="var(--color-blue)">
          <circle v-for="n in 9" :key="'e' + n" :cx="7 + ((n - 1) % 3) * 3.6" :cy="50 + Math.floor((n - 1) / 3) * 3.6" r=".9" />
        </g>
        <path d="M21 72h7M24.5 68.5v7M58 38h6M61 35v6" stroke="var(--color-blue)" stroke-width="2" stroke-linecap="round" />
        <rect x="20" y="18" width="9" height="4" fill="var(--color-blue)" stroke="var(--color-ink)" stroke-width="1" transform="rotate(22 24.5 20)" />
        <rect x="40" y="46" width="8" height="3.6" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="1" transform="rotate(-30 44 48)" />
        <path d="M24 92a6 6 0 0 1 12 0" fill="none" stroke="var(--color-ink)" stroke-width="1.6" />
        <circle cx="35" cy="66" r="3.6" fill="none" stroke="var(--color-yellow)" stroke-width="2" />
        <circle cx="61" cy="24" r="2.4" fill="var(--color-green)" stroke="var(--color-ink)" stroke-width=".9" />
        <circle cx="10" cy="76" r="2.2" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width=".9" />
      </template>

      <!-- 金扇：裝飾藝術，黑底金線，上下各一把扇子、中間一排菱形 -->
      <template v-else-if="props.id === 'deco'">
        <rect width="70" height="100" fill="var(--color-ink)" />
        <g v-for="r in [0, 180]" :key="r" :transform="`rotate(${r} 35 50)`">
          <path v-for="i in fanWedges" :key="i" :d="wedge(i)" fill="var(--color-yellow)" opacity=".2" />
          <path v-for="a in FAN_RAYS" :key="a" :d="ray(a)" stroke="var(--color-yellow)" stroke-width=".6" />
          <path d="M5 96A30 30 0 0 1 65 96M13 96A22 22 0 0 1 57 96M23 96A12 12 0 0 1 47 96" fill="none" stroke="var(--color-yellow)" stroke-width=".9" />
          <path d="M29 96A6 6 0 0 1 41 96Z" fill="var(--color-yellow)" />
        </g>
        <path d="M4 44.5H66M4 55.5H66" stroke="var(--color-yellow)" stroke-width=".7" />
        <path v-for="(x, i) in DIAMONDS" :key="x" :d="`M${x} 46.2L${x + 3.8} 50L${x} 53.8L${x - 3.8} 50Z`" :fill="i % 2 ? 'none' : 'var(--color-yellow)'" stroke="var(--color-yellow)" stroke-width=".7" />
        <rect x="3.5" y="3.5" width="63" height="93" rx="3" fill="none" stroke="var(--color-yellow)" stroke-width=".9" />
        <rect x="5.6" y="5.6" width="58.8" height="88.8" rx="2" fill="none" stroke="var(--color-yellow)" stroke-width=".4" />
      </template>

      <!-- 葉影：綠底滿版葉子＋幾顆紅果子 -->
      <template v-else-if="props.id === 'botanic'">
        <rect width="70" height="100" fill="var(--color-green)" />
        <g v-for="(l, i) in LEAVES" :key="i" :transform="`translate(${l[0]} ${l[1]}) rotate(${l[2]}) scale(${l[3]})`">
          <path :d="LEAF" :fill="l[4]" stroke="var(--color-ink)" stroke-width=".85" stroke-linejoin="round" />
          <path v-if="up()" d="M2 0H21M8 0l4-3.4M8 0l4 3.4M14 0l3.4-2.6M14 0l3.4 2.6" fill="none" stroke="var(--color-ink)" stroke-width=".5" stroke-linecap="round" opacity=".45" />
        </g>
        <circle v-for="(b, i) in up() ? BERRIES : []" :key="'b' + i" :cx="b[0]" :cy="b[1]" r="2.1" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width=".8" />
      </template>

      <!-- 風車：拼布風車滿版＋米白內框 -->
      <template v-else-if="props.id === 'pinwheel'">
        <rect width="70" height="100" :fill="`url(#${p('pw')})`" />
        <rect x="3" y="3" width="64" height="94" rx="4" fill="none" stroke="var(--color-card)" stroke-width="2.4" />
        <rect x="4.6" y="4.6" width="60.8" height="90.8" rx="3" fill="none" stroke="var(--color-ink)" stroke-width=".7" />
      </template>

      <!-- classic：原本的鈷藍網點 -->
      <template v-else>
        <rect width="70" height="100" fill="var(--color-blue)" />
        <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('dots')})`" />
        <circle cx="35" cy="50" r="13" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2" />
        <circle cx="35" cy="50" r="5.5" fill="var(--color-red)" />
      </template>
    </g>

    <!-- 閃亮：外圈金框＋兩個角落小亮點＋飛出去時一道光掃過去 -->
    <template v-if="props.tier >= 2">
      <rect x="2.2" y="2.2" width="65.6" height="95.6" rx="4.8" fill="none" stroke="var(--color-yellow)" stroke-width="1.8" />
      <rect x="3.3" y="3.3" width="63.4" height="93.4" rx="4" fill="none" stroke="var(--color-ink)" stroke-width=".45" opacity=".55" />
      <path d="M59 8l1.2 3.1 3.1 1.2-3.1 1.2L59 16.6l-1.2-3.1-3.1-1.2 3.1-1.2z" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width=".6" />
      <path d="M11 84l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width=".5" />
      <g :clip-path="`url(#${p('c')})`">
        <g transform="rotate(20 35 50)"><rect ref="sheen" class="cb-sheen" x="-40" y="-20" width="34" height="140" :fill="`url(#${p('sh')})`" /></g>
      </g>
    </template>
    <rect x="0" y="0" width="70" height="100" rx="6" fill="none" stroke="var(--color-ink)" stroke-width="2.2" />
  </g>
</template>

<style scoped>
.cb-sheen {
  opacity: 0;
}
</style>
