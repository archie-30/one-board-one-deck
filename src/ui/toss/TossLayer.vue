<script setup lang="ts">
// 丟道具的動畫圖層（App 層，蓋在對局上面、完全不吃點擊，不會擋到棋盤和按鈕）
import { watch } from 'vue'
import { route } from '@/core/nav'
import { flights } from '@/core/toss'
import TossFlight from './TossFlight.vue'

// 換頁（離開對局、轉蛋頁回主畫面…）時把還在飛的、還留著的污漬全部收掉，不殘留在新的那一頁（v1.1.4）
watch(
  () => route.value,
  () => flights.splice(0),
)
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
