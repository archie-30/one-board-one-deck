<script setup lang="ts">
// 海戰棋封面：一小片 6 × 6 的海，一艘三格的船已經被打中兩格。
// 停在這張卡片上時循環播放：準星從旁邊移到第三格 → 縮一下開火 → 爆開 → 整艘船亮出來、打沉變暗 → 淡回來
defineProps<{ active?: boolean }>()
const N = 6
const C = 15
const X0 = 100 - (N * C) / 2
const Y0 = 66 - (N * C) / 2
const cx = (c: number) => X0 + c * C + C / 2
const cy = (r: number) => Y0 + r * C + C / 2
const lines = Array.from({ length: N - 1 }, (_, k) => `M${X0 + (k + 1) * C} ${Y0}v${N * C}M${X0} ${Y0 + (k + 1) * C}h${N * C}`).join('')
const misses: [number, number][] = [
  [0, 4],
  [4, 1],
  [3, 5],
]
const hits: [number, number][] = [
  [2, 1],
  [2, 2],
]
const target: [number, number] = [2, 3]
</script>

<template>
  <svg viewBox="0 0 200 130" class="cover" :class="{ active }" aria-hidden="true">
    <rect :x="X0 + 1.4" :y="Y0 + 1.4" :width="N * C" :height="N * C" rx="2.5" fill="var(--color-ink)" />
    <rect :x="X0" :y="Y0" :width="N * C" :height="N * C" rx="2.5" class="sea" />
    <path :d="lines" class="lines" />
    <!-- 打沉之後亮出來的船 -->
    <rect :x="cx(1) - C / 2 + 1.6" :y="cy(2) - C / 2 + 1.6" :width="3 * C - 3.2" :height="C - 3.2" :rx="(C - 3.2) / 2" class="ship" />
    <g v-for="([r, c], k) in misses" :key="`m${k}`" :transform="`translate(${cx(c)} ${cy(r)})`">
      <circle r="4.5" class="ripple" />
      <circle r="1.6" class="dot" />
    </g>
    <g v-for="([r, c], k) in [...hits, target]" :key="`h${k}`" :transform="`translate(${cx(c)} ${cy(r)})`" :class="{ last: k === hits.length }">
      <g class="boom">
        <circle r="6.2" class="flash" />
        <path d="M0-5 1.4-1.9 4.6-2.9 2.7 0 4.6 2.9 1.4 1.9 0 5-1.4 1.9-4.6 2.9-2.7 0-4.6-2.9-1.4-1.9Z" class="spark" />
        <circle r="1.6" class="core" />
      </g>
    </g>
    <g class="aim" :style="{ '--dx': `${-2 * C}px`, '--dy': `${C}px` }">
      <g :transform="`translate(${cx(target[1])} ${cy(target[0])})`">
        <g class="sight">
          <circle r="5.6" />
          <path d="M0-8.4v4.2M0 4.2v4.2M-8.4 0h4.2M4.2 0h4.2" />
        </g>
      </g>
    </g>
  </svg>
</template>

<style scoped>
.cover {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.sea {
  fill: color-mix(in srgb, var(--color-blue) 16%, var(--color-card));
  stroke: var(--color-ink);
  stroke-width: 0.9;
}
.lines {
  fill: none;
  stroke: color-mix(in srgb, var(--color-blue) 40%, transparent);
  stroke-width: 0.5;
}
.ship {
  fill: color-mix(in srgb, var(--color-ink) 55%, var(--color-paper-2));
  stroke: var(--color-ink);
  stroke-width: 0.8;
  opacity: 0;
}
.ripple {
  fill: none;
  stroke: var(--color-blue);
  stroke-width: 0.6;
  opacity: 0.6;
}
.dot {
  fill: var(--color-blue);
}
.flash {
  fill: var(--color-yellow);
  opacity: 0.35;
}
.spark {
  fill: var(--color-red);
  stroke: var(--color-ink);
  stroke-width: 0.6;
  stroke-linejoin: round;
}
.core {
  fill: var(--color-yellow);
}
.last .boom {
  opacity: 0;
}
.sight {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 1.3;
  stroke-linecap: round;
}
.aim {
  opacity: 0;
}
.active .aim {
  animation: aim 3.6s infinite;
}
.active .sight {
  animation: shoot 3.6s infinite;
}
.active .last .boom {
  animation: boom 3.6s var(--ease-back) infinite;
}
.active .ship {
  animation: ship 3.6s infinite;
}
@keyframes aim {
  0% {
    opacity: 0;
    transform: translate(var(--dx), var(--dy));
  }
  8% {
    opacity: 1;
    transform: translate(var(--dx), var(--dy));
    animation-timing-function: var(--ease-out);
  }
  28%,
  40% {
    opacity: 1;
    transform: none;
  }
  46%,
  100% {
    opacity: 0;
    transform: none;
  }
}
@keyframes shoot {
  0%,
  32% {
    scale: 1;
  }
  38% {
    scale: 0.6;
  }
  44%,
  100% {
    scale: 1;
  }
}
@keyframes boom {
  0%,
  40% {
    opacity: 0;
    scale: 0.2;
  }
  48% {
    opacity: 1;
    scale: 1.35;
  }
  56%,
  86% {
    opacity: 1;
    scale: 1;
  }
  96%,
  100% {
    opacity: 0;
    scale: 1;
  }
}
@keyframes ship {
  0%,
  56% {
    opacity: 0;
  }
  64%,
  86% {
    opacity: 1;
  }
  96%,
  100% {
    opacity: 0;
  }
}
</style>
