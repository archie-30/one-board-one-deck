<script setup lang="ts">
// 角力棋封面：六角形棋盤上黑白彈珠。
// 停在這張卡片上時循環播放：中間一排三顆黑子往右推 → 兩顆白子被擠過去，最前面那顆掉出棋盤 → 淡回來
import { QR } from '@/engine/abalone/rules'
defineProps<{ active?: boolean }>()
const D = 10.5
const H = (D * Math.sqrt(3)) / 2
const X0 = 100
const Y0 = 65
const px = (q: number, r: number) => X0 + (q + r / 2) * D
const py = (r: number) => Y0 + r * H
const R = 4.3
const hex = (rr: number) =>
  Array.from({ length: 6 }, (_, k) => [X0 + Math.cos((k * Math.PI) / 3) * rr, Y0 + Math.sin((k * Math.PI) / 3) * rr].join(',')).join(' ')
/** 靜止的彈珠（[q, r, 黑?]） */
const still: [number, number, boolean][] = [
  [-2, 3, true],
  [-1, 3, true],
  [0, 3, true],
  [-3, 4, true],
  [-2, 4, true],
  [-1, 2, true],
  [1, -3, false],
  [2, -3, false],
  [0, -3, false],
  [2, -4, false],
  [3, -4, false],
  [0, -1, false],
]
/** 推的三顆黑子、被推的兩顆白子（最前面那顆掉下去） */
const pushers: [number, number][] = [
  [0, 0],
  [1, 0],
  [2, 0],
]
</script>

<template>
  <svg viewBox="0 0 200 130" class="cover" :class="{ active }" aria-hidden="true">
    <polygon :points="hex(57)" transform="translate(1.2 1.5)" fill="var(--color-ink)" />
    <polygon :points="hex(57)" class="plate" />
    <polygon :points="hex(50)" class="gut" />
    <polygon :points="hex(46)" class="plate" />
    <circle v-for="([q, r], k) in QR" :key="`h${k}`" :cx="px(q, r)" :cy="py(r)" :r="R * 0.85" class="hole" />
    <g v-for="([q, r, b], k) in still" :key="`s${k}`">
      <circle :cx="px(q, r) + 0.7" :cy="py(r) + 0.9" :r="R" fill="var(--color-ink)" opacity="0.35" />
      <circle :cx="px(q, r)" :cy="py(r)" :r="R" :class="b ? 'b' : 'w'" />
    </g>
    <g class="push" :style="{ '--d': `${D}px` }">
      <g v-for="([q, r], k) in pushers" :key="`p${k}`">
        <circle :cx="px(q, r) + 0.7" :cy="py(r) + 0.9" :r="R" fill="var(--color-ink)" opacity="0.35" />
        <circle :cx="px(q, r)" :cy="py(r)" :r="R" class="b" />
        <circle :cx="px(q, r) - 1.4" :cy="py(r) - 1.5" r="1.1" class="shine" />
      </g>
    </g>
    <g class="push" :style="{ '--d': `${D}px` }">
      <circle :cx="px(3, 0) + 0.7" :cy="py(0) + 0.9" :r="R" fill="var(--color-ink)" opacity="0.35" />
      <circle :cx="px(3, 0)" :cy="py(0)" :r="R" class="w" />
    </g>
    <g class="fall" :style="{ '--d': `${D}px`, transformOrigin: `${px(4, 0)}px ${py(0)}px` }">
      <circle :cx="px(4, 0)" :cy="py(0)" :r="R" class="w" />
    </g>
  </svg>
</template>

<style scoped>
.cover {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.plate {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 1;
}
.gut {
  fill: #e6d6b4;
  stroke: var(--color-ink);
  stroke-width: 0.8;
}
.hole {
  fill: #dccba6;
}
.b,
.w {
  stroke: var(--color-ink);
  stroke-width: 1;
}
.b {
  fill: var(--color-ink);
}
.w {
  fill: var(--color-card);
}
.shine {
  fill: #fff;
  opacity: 0.55;
}
.push,
.fall {
  transform-box: view-box;
}
.active .push {
  animation: push 3.4s var(--ease-in-out) infinite;
}
.active .fall {
  animation: fall 3.4s var(--ease-in-out) infinite;
}
/* 往右推一格 */
@keyframes push {
  0%,
  18% {
    transform: none;
    opacity: 1;
  }
  36%,
  84% {
    transform: translateX(var(--d));
    opacity: 1;
  }
  92% {
    transform: translateX(var(--d));
    opacity: 0;
  }
  100% {
    transform: none;
    opacity: 1;
  }
}
/* 最前面那顆白子被擠出去：滑出邊緣、往下掉進溝裡 */
@keyframes fall {
  0%,
  18% {
    transform: none;
    opacity: 1;
  }
  36% {
    transform: translateX(var(--d));
  }
  52%,
  84% {
    transform: translate(calc(var(--d) * 1.7), 6px) scale(0.75);
    opacity: 1;
  }
  92% {
    opacity: 0;
  }
  100% {
    transform: none;
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .active .push,
  .active .fall {
    animation: none;
  }
}
</style>
