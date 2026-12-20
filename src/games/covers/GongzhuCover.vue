<script setup lang="ts">
// 拱豬封面：桌上一張黑桃 A，停在這張卡片上時循環播放：豬（黑桃 Q）從右上飛進來壓在 A 上 → 跳出「-100」→ 整墩收走
import Card from '@/ui/art/Card.vue'
defineProps<{ active?: boolean }>()
</script>

<template>
  <svg viewBox="0 0 200 130" class="cover" :class="{ active }" aria-hidden="true">
    <g class="trick">
      <g transform="translate(30 18) rotate(-8 35 50)"><Card rank="A" :suit="3" /></g>
      <g class="pig"><g transform="translate(84 14) rotate(9 35 50)"><Card rank="Q" :suit="3" /></g></g>
    </g>
    <g class="pts"><text x="119" y="76" text-anchor="middle" class="t-slab">-100</text></g>
  </svg>
</template>

<style scoped>
.cover {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.trick,
.pig,
.pts {
  transform-box: view-box;
}
.pts text {
  font-size: 26px;
  fill: var(--color-red);
  stroke: var(--color-paper);
  stroke-width: 5px;
  paint-order: stroke;
}
.pts {
  opacity: 0;
  transform-origin: 119px 70px;
}
.active .pig {
  animation: pig 3.4s var(--ease-out) infinite;
}
.active .trick {
  animation: take 3.4s var(--ease-in-out, ease-in-out) infinite;
}
.active .pts {
  animation: pts 3.4s var(--ease-back) infinite;
}
@keyframes pig {
  0%,
  6% {
    transform: translate(70px, -40px) rotate(24deg);
    opacity: 0;
  }
  26%,
  100% {
    transform: none;
    opacity: 1;
  }
}
@keyframes take {
  0%,
  70% {
    transform: none;
    opacity: 1;
  }
  88%,
  100% {
    transform: translate(-70px, 20px) scale(0.6);
    opacity: 0;
  }
}
@keyframes pts {
  0%,
  28% {
    opacity: 0;
    transform: scale(0.4);
  }
  36%,
  66% {
    opacity: 1;
    transform: none;
  }
  76%,
  100% {
    opacity: 0;
    transform: translateY(-8px);
  }
}
</style>
