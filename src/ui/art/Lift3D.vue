<script setup lang="ts">
// 棋子的厚度（3D 視角時才有）：頂面（slot）往「上」抬 z，底下一層層疊出側邊（照棋子的形狀，黑框＋側邊顏色），
// 看起來就是一塊有厚度的圓餅／方塊。往哪邊算「上」由 Board3D 給的 CSS 變數決定（--b3-ux／--b3-uy），轉視角不用重畫。
// 2D 時不畫側邊、頂面不動，跟原本一模一樣。
import { computed } from 'vue'
import { view3d } from '@/core/board3d'

const props = withDefaults(
  defineProps<{
    /** 形狀：圓（cx, cy, r）或圓角方塊（cx, cy, w, h, rx） */
    cx: number
    cy: number
    r?: number
    w?: number
    h?: number
    rx?: number
    /** 厚度（棋盤座標單位） */
    z: number
    /** 側邊顏色 */
    side?: string
    /** 黑框粗細 */
    sw?: number
    /** 側邊疊幾層（越多越平滑）；0＝沒有側邊，只是整顆抬起來（彈珠、圓球） */
    steps?: number
    /** 棋子所在的那一層被 SVG 轉了幾度（例如星形跳棋整盤轉過來），「往上」要轉回來 */
    turn?: number
  }>(),
  { r: 0, w: 0, h: 0, rx: 0, side: 'var(--color-ink)', sw: 0.5, steps: 4, turn: 0 },
)
/** 從上到下（上面的先畫，下面的蓋過它的下緣，只留外圍的黑框） */
const layers = computed(() => Array.from({ length: props.steps }, (_, i) => (props.z * (props.steps - 1 - i)) / props.steps))
</script>

<template>
  <g :style="turn ? { '--turn': turn } : undefined">
    <template v-if="view3d.on && z > 0">
      <g v-for="(k, i) in layers" :key="i" class="l3s" :style="{ '--k': k }">
        <circle v-if="r" :cx="cx" :cy="cy" :r="r" :fill="side" stroke="var(--color-ink)" :stroke-width="sw" />
        <rect v-else :x="cx - w / 2" :y="cy - h / 2" :width="w" :height="h" :rx="rx" :fill="side" stroke="var(--color-ink)" :stroke-width="sw" />
      </g>
    </template>
    <g class="l3t" :style="{ '--k': view3d.on ? z : 0 }"><slot /></g>
  </g>
</template>
