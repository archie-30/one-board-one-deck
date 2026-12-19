<script setup lang="ts">
// 十三隻封面：三墩牌（頭 3、中 5、尾 5）。停在這張卡片上時循環播放：
// 三墩由上到下一墩一墩滑進來排好 → 右邊蓋一個「打槍」章 → 停一下 → 收掉重來
import Card from '@/ui/art/Card.vue'
defineProps<{ active?: boolean }>()

const ROWS = [
  { y: 2, cards: [['Q', 3], ['Q', 1], ['5', 0]] },
  { y: 40, cards: [['7', 2], ['7', 0], ['7', 3], ['4', 1], ['4', 2]] },
  { y: 78, cards: [['10', 3], ['J', 3], ['Q', 3], ['K', 3], ['A', 3]] },
] as const
const STEP = 20
</script>

<template>
  <svg viewBox="0 0 200 130" class="cover" :class="{ active }" aria-hidden="true">
    <g v-for="(row, ri) in ROWS" :key="ri" class="row" :style="{ '--d': `${ri * 0.32}s` }">
      <g v-for="(c, i) in row.cards" :key="i" :transform="`translate(${74 - ((row.cards.length - 1) * STEP) / 2 + i * STEP} ${row.y}) scale(0.46)`">
        <Card :rank="c[0]" :suit="c[1]" />
      </g>
    </g>
    <!-- 打槍 -->
    <g class="stamp" transform="translate(166 66) rotate(-12)">
      <circle r="22" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="2.4" />
      <circle r="16" fill="none" stroke="var(--color-card)" stroke-width="1.6" stroke-dasharray="3 2.4" />
      <path d="M-8 0 h16 M0 -8 v16" stroke="var(--color-card)" stroke-width="3" stroke-linecap="round" />
    </g>
  </svg>
</template>

<style scoped>
.cover {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.row,
.stamp {
  transform-box: fill-box;
  transform-origin: center;
}
.active .row {
  animation: row 4s var(--ease-out) var(--d) infinite;
}
.active .stamp {
  animation: stamp 4s var(--ease-back) infinite;
}
/* 從右邊滑進來排好，最後淡掉收走 */
@keyframes row {
  0% {
    opacity: 0;
    translate: 26px 0;
  }
  12%,
  80% {
    opacity: 1;
    translate: 0 0;
  }
  90%,
  100% {
    opacity: 0;
    translate: 0 0;
  }
}
@keyframes stamp {
  0%,
  36% {
    opacity: 0;
    scale: 1.8;
  }
  44%,
  84% {
    opacity: 1;
    scale: 1;
  }
  94%,
  100% {
    opacity: 0;
    scale: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .active .row,
  .active .stamp {
    animation: none;
  }
}
</style>
