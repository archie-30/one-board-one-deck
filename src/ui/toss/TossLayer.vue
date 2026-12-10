<script setup lang="ts">
// 丟道具的動畫圖層（App 層，蓋在對局上面、完全不吃點擊，不會擋到棋盤和按鈕）
import { flights } from '@/core/toss'
import TossFlight from './TossFlight.vue'
</script>

<template>
  <div class="toss-layer" aria-hidden="true">
    <TossFlight v-for="f in flights" :key="f.key" :flight="f" />
  </div>
</template>

<style scoped>
.toss-layer {
  position: fixed;
  inset: 0;
  z-index: 930;
  pointer-events: none;
  contain: layout style;
}
</style>
