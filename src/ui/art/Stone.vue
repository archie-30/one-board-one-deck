<script setup lang="ts">
// 一顆棋子：平面圓形＋黑框＋右下實心陰影；3D 視角時頂面抬起來、底下有側邊（有厚度的棋石，Lift3D）
import Lift3D from './Lift3D.vue'

withDefaults(defineProps<{ cx: number; cy: number; r: number; black?: boolean; shadow?: boolean }>(), { shadow: true })
</script>

<template>
  <g>
    <circle v-if="shadow" :cx="cx + r * 0.16" :cy="cy + r * 0.2" :r="r" fill="var(--color-ink)" />
    <Lift3D :cx="cx" :cy="cy" :r="r" :z="r * 0.5" :side="black ? '#2b2926' : '#d6cdb9'" :sw="r * 0.2" :steps="3">
      <circle :cx="cx" :cy="cy" :r="r" :fill="black ? 'var(--color-ink)' : 'var(--color-card)'" stroke="var(--color-ink)" :stroke-width="r * 0.2" />
      <circle v-if="black" :cx="cx - r * 0.32" :cy="cy - r * 0.32" :r="r * 0.18" fill="rgb(251 248 241 / .45)" />
    </Lift3D>
  </g>
</template>
