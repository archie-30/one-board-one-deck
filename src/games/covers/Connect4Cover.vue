<script setup lang="ts">
// 四子棋封面：直立的 7 × 6 小棋盤，紅子斜著差一顆就連成四。
// 停在這張卡片上時循環播放：紅子從上面掉進那一行 → 斜的四顆亮起黃圈 → 淡回來
defineProps<{ active?: boolean }>()
const COLS = 7
const ROWS = 6
const C = 14
const X0 = 100 - (COLS * C) / 2
const Y0 = 68 - (ROWS * C) / 2
const cx = (c: number) => X0 + c * C + C / 2
const cy = (r: number) => Y0 + r * C + C / 2
const R = C * 0.39
const holes = Array.from({ length: COLS * ROWS }, (_, i) => [Math.floor(i / COLS), i % COLS] as const)
const rows = ['.......', '.......', '.......', '...RR..', '..RBB..', '.RBRBB.']
const discs = rows.flatMap((line, r) => line.split('').flatMap((ch, c) => (ch === '.' ? [] : [{ r, c, side: ch === 'R' ? 0 : 1 }])))
const drop: [number, number] = [2, 4]
const chain: [number, number][] = [
  [5, 1],
  [4, 2],
  [3, 3],
  drop,
]
</script>

<template>
  <svg viewBox="0 0 200 130" class="cover" :class="{ active }" aria-hidden="true">
    <rect :x="X0 + 1.2" :y="Y0 + 1.2" :width="COLS * C" :height="ROWS * C" rx="3" fill="var(--color-ink)" />
    <rect :x="X0" :y="Y0" :width="COLS * C" :height="ROWS * C" rx="3" class="panel" />
    <circle v-for="[r, c] in holes" :key="`h${r}${c}`" :cx="cx(c)" :cy="cy(r)" :r="R" class="hole" />
    <g v-for="d in discs" :key="`d${d.r}${d.c}`">
      <circle :cx="cx(d.c) + 0.8" :cy="cy(d.r) + 1" :r="R" fill="var(--color-ink)" />
      <circle :cx="cx(d.c)" :cy="cy(d.r)" :r="R" :class="d.side ? 's1' : 's0'" />
    </g>
    <g class="drop" :style="{ '--fall': `${-(drop[0] * C + C)}px` }">
      <circle :cx="cx(drop[1]) + 0.8" :cy="cy(drop[0]) + 1" :r="R" fill="var(--color-ink)" />
      <circle :cx="cx(drop[1])" :cy="cy(drop[0])" :r="R" class="s0" />
    </g>
    <circle v-for="([r, c], k) in chain" :key="`g${k}`" :cx="cx(c)" :cy="cy(r)" :r="R * 1.25" class="ring" :style="{ '--k': k }" />
  </svg>
</template>

<style scoped>
.cover {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.panel {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.9;
}
.hole {
  fill: var(--color-paper-2);
  stroke: var(--color-ink);
  stroke-width: 0.7;
}
.s0,
.s1 {
  stroke: var(--color-ink);
  stroke-width: 0.9;
}
.s0 {
  fill: var(--color-red);
}
.s1 {
  fill: var(--color-blue);
}
.drop {
  opacity: 0;
}
.ring {
  fill: none;
  stroke: var(--color-yellow);
  stroke-width: 2;
  opacity: 0;
}
.active .drop {
  animation: drop 3.2s infinite;
}
.active .ring {
  animation: glow 3.2s ease-out infinite;
  animation-delay: calc(var(--k) * 70ms);
}
@keyframes drop {
  0%,
  10% {
    opacity: 0;
    transform: translateY(var(--fall));
    animation-timing-function: cubic-bezier(0.5, 0, 0.75, 0.4);
  }
  12% {
    opacity: 1;
    transform: translateY(var(--fall));
    animation-timing-function: cubic-bezier(0.5, 0, 0.75, 0.4);
  }
  26% {
    transform: translateY(0);
  }
  30% {
    transform: translateY(-2px);
  }
  34%,
  84% {
    opacity: 1;
    transform: none;
  }
  96%,
  100% {
    opacity: 0;
    transform: none;
  }
}
@keyframes glow {
  0%,
  36% {
    opacity: 0;
  }
  46%,
  80% {
    opacity: 1;
  }
  92%,
  100% {
    opacity: 0;
  }
}
</style>
