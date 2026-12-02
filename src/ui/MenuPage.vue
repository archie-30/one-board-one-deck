<script setup lang="ts">
// 暫停選單裡打開的規則說明、規則設定：整個畫面的一頁（樣子跟設定頁一樣：左上大標題、粗黑線、中間可捲動、
// 最下面一排左邊「返回」）。蓋在暫停選單上面（z-index 950），關掉回到暫停選單。
// role=dialog＋data-back：Android 返回鍵（core/native.ts）找最上面的視窗按它的返回。
import { ref, watch } from 'vue'
import { hotFace } from '@/core/hotseat'
import Btn from './Btn.vue'

const props = defineProps<{ open: boolean; title: string; label: string; back: string }>()
const emit = defineEmits<{ close: [] }>()
/** 同機雙打：玩家 2 打開的就整頁倒過來 */
const turned = ref(false)
watch(
  () => props.open,
  (o) => o && (turned.value = hotFace.value === 1),
  { immediate: true },
)
</script>

<template>
  <Transition name="mp">
    <section v-if="open" class="mp" :class="{ turned }" role="dialog" aria-modal="true">
      <div class="backdrop" />
      <header class="head">
        <h1 class="t-black title"><span class="mask"><span>{{ title }}</span></span></h1>
        <p class="t-label rise" style="--i: 2">{{ label }}</p>
      </header>
      <div class="rule wipe" style="--i: 2" />
      <div class="body scroll-y rise" style="--i: 2"><slot /></div>
      <footer class="foot rise" style="--i: 3">
        <Btn icon="back" size="sm" data-back @click="emit('close')">{{ back }}</Btn>
        <slot name="foot" />
      </footer>
    </section>
  </Transition>
</template>

<style scoped>
.mp.turned {
  rotate: 180deg;
}
.mp {
  position: fixed;
  inset: 0;
  z-index: 950;
  display: flex;
  flex-direction: column;
  padding: calc(0.9rem + var(--cut-t)) calc(1.6rem + var(--cut-r)) calc(0.8rem + var(--cut-b)) calc(1.6rem + var(--cut-l));
}
.backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--color-paper);
}
.head {
  display: flex;
  align-items: baseline;
  gap: 1.2rem;
}
.title {
  font-size: 2.3rem;
  line-height: 1.1;
}
.rule {
  height: 0.22rem;
  margin: 0.35rem 0 0.5rem;
  background: var(--color-ink);
}
.body {
  min-height: 0;
  flex: 1;
  padding-right: 0.8rem;
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding-top: 0.5rem;
}
.mp-enter-active {
  transition:
    opacity 220ms var(--ease-out),
    transform 320ms var(--ease-out);
}
.mp-leave-active {
  transition:
    opacity 200ms cubic-bezier(0.4, 0, 1, 1),
    transform 200ms cubic-bezier(0.4, 0, 1, 1);
}
.mp-enter-from {
  opacity: 0;
  transform: translateY(1rem);
}
.mp-leave-to {
  opacity: 0;
  transform: translateY(0.8rem);
}
@media (prefers-reduced-motion: reduce) {
  .mp-enter-active,
  .mp-leave-active {
    transition: none;
  }
}
</style>
