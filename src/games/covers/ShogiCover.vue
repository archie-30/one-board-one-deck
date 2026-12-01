<script setup lang="ts">
// 將棋封面：木頭棋盤的一角，對方的玉（尖端朝下）、你的步。停在這張卡片上時循環播放：
// 持駒的金從上面落下來「打入」在玉的正前方（頭金）→ 玉嚇得抖一下 → 金飄回去重來
defineProps<{ active?: boolean }>()
const C = 26
const x = (c: number) => 24 + c * C
const y = (r: number) => 4 + r * C
const PENT = '0,-11 8,-7 9.6,10.4 -9.6,10.4 -8,-7'
</script>

<template>
  <svg viewBox="0 0 200 130" class="cover" :class="{ active }" aria-hidden="true">
    <rect x="22" y="6" width="166" height="130" fill="var(--color-ink)" />
    <rect x="18" y="2" width="166" height="130" fill="#f2c66d" stroke="var(--color-ink)" stroke-width="2.4" />
    <g stroke="var(--color-ink)" stroke-width="1.1">
      <line v-for="r in 5" :key="`h${r}`" :x1="18" :x2="184" :y1="y(r - 1) + 0" :y2="y(r - 1) + 0" />
      <line v-for="c in 7" :key="`v${c}`" :x1="x(c - 1) - 6" :x2="x(c - 1) - 6" :y1="2" :y2="132" />
    </g>
    <circle :cx="x(3) - 6" :cy="y(3)" r="2" fill="var(--color-ink)" />
    <!-- 對方的玉（尖端朝下） -->
    <g class="king" :transform="`translate(${x(2) + 7} ${y(0) + 13})`">
      <g transform="rotate(180)">
        <polygon :points="PENT" fill="var(--color-ink)" transform="translate(1.6 2)" />
        <polygon :points="PENT" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="1.3" stroke-linejoin="round" />
        <text y="5.5" class="t">玉</text>
      </g>
    </g>
    <!-- 你的步 -->
    <g :transform="`translate(${x(2) + 7} ${y(2) + 13})`">
      <polygon :points="PENT" fill="var(--color-ink)" transform="translate(1.6 2)" />
      <polygon :points="PENT" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="1.3" stroke-linejoin="round" />
      <text y="5.5" class="t">步</text>
    </g>
    <g :transform="`translate(${x(4) + 7} ${y(3) + 13})`">
      <polygon :points="PENT" fill="var(--color-ink)" transform="translate(1.6 2)" />
      <polygon :points="PENT" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="1.3" stroke-linejoin="round" />
      <text y="5.5" class="t" fill="var(--color-red)">龍</text>
    </g>
    <!-- 打入的金 -->
    <g class="gold">
      <polygon :points="PENT" fill="var(--color-ink)" transform="translate(1.6 2)" />
      <polygon :points="PENT" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="1.3" stroke-linejoin="round" />
      <text y="5.5" class="t">金</text>
    </g>
  </svg>
</template>

<style scoped>
.cover {
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.t {
  font-size: 13px;
  font-weight: 900;
  text-anchor: middle;
  fill: var(--color-ink);
}
.gold {
  transform-box: view-box;
  transform: translate(83px, 43px);
}
.king {
  transform-box: fill-box;
}
.active .gold {
  animation: drop 3.4s var(--ease-out) infinite;
}
.active .king > g {
  animation: shake 3.4s linear infinite;
}
/* 金：從左上方放大浮著飛過來，落在玉的正前方、壓扁一下 */
@keyframes drop {
  0%,
  6% {
    opacity: 0;
    transform: translate(28px, 12px) scale(1.6);
  }
  20% {
    opacity: 1;
    transform: translate(70px, 26px) scale(1.4);
  }
  30% {
    transform: translate(83px, 43px) scale(1);
  }
  34% {
    transform: translate(83px, 43px) scale(1.12, 0.9);
  }
  38%,
  78% {
    opacity: 1;
    transform: translate(83px, 43px);
  }
  90%,
  100% {
    opacity: 0;
    transform: translate(83px, 30px) scale(0.8);
  }
}
@keyframes shake {
  0%,
  34% {
    transform: rotate(180deg);
  }
  38% {
    transform: rotate(180deg) translateX(-2.5px);
  }
  42% {
    transform: rotate(180deg) translateX(2.5px);
  }
  46% {
    transform: rotate(180deg) translateX(-2px);
  }
  50%,
  100% {
    transform: rotate(180deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .active .gold,
  .active .king > g {
    animation: none;
  }
}
</style>
