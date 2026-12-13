<script setup lang="ts">
// 開發者模式的入口（core/devMode.ts；只有網頁版）：連續按五次 0 跳密碼視窗；開著時右上角一個小標「開發者模式」。
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createZeroCounter, devAsk, devMode, tryDev } from '@/core/devMode'
import { isApp } from '@/core/native'
import { playSound } from '@/core/audio'
import { S } from '@/data/strings'
import Btn from './Btn.vue'
import Dialog from './Dialog.vue'

const T = S.dev
const code = ref('')
const wrong = ref(false)
const toast = ref(false)
const input = ref<HTMLInputElement>()
const count = createZeroCounter()

function onKey(e: KeyboardEvent) {
  if (isApp || devMode.value || devAsk.value || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  if (count(e.key, performance.now())) {
    code.value = ''
    wrong.value = false
    devAsk.value = true
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
watch(devAsk, async (v) => {
  if (!v) return
  await nextTick()
  window.setTimeout(() => input.value?.focus(), 60)
})

let toastT = 0
function submit() {
  if (tryDev(code.value)) {
    devAsk.value = false
    playSound('win')
    toast.value = true
    window.clearTimeout(toastT)
    toastT = window.setTimeout(() => (toast.value = false), 4200)
    return
  }
  playSound('tap')
  wrong.value = false
  void nextTick(() => (wrong.value = true))
  code.value = ''
  input.value?.focus()
}
</script>

<template>
  <Teleport to="body">
    <Dialog :open="devAsk" :title="T.title" :label="T.label" tone="ink" close-x @close="devAsk = false">
      <form class="dv" @submit.prevent="submit">
        <label class="t-label ask" for="obod-dev">{{ T.ask }}</label>
        <input
          id="obod-dev"
          ref="input"
          v-model="code"
          class="t-slab in"
          :class="{ bad: wrong }"
          type="password"
          inputmode="numeric"
          autocomplete="off"
          maxlength="16"
          @keydown.esc.stop="devAsk = false"
        />
        <p class="t-label err" :class="{ on: wrong }">{{ wrong ? T.wrong : '' }}</p>
      </form>
      <template #actions>
        <Btn size="sm" data-back @click="devAsk = false">{{ T.cancel }}</Btn>
        <Btn size="sm" tone="ink" @click="submit">{{ T.ok }}</Btn>
      </template>
    </Dialog>
    <Transition name="dvt">
      <p v-if="toast" class="t-label dvtoast">{{ T.on }}</p>
    </Transition>
    <span v-if="devMode" class="t-label dvbadge">{{ T.badge }}</span>
  </Teleport>
</template>

<style scoped>
.dv {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.ask {
  color: var(--color-ink-2);
}
.in {
  width: 100%;
  padding: 0.4rem 0.6rem;
  border: 0.13rem solid var(--color-ink);
  background: var(--color-card);
  font-size: 1.3rem;
  letter-spacing: 0.3em;
  outline: none;
}
.in:focus {
  box-shadow: 0.16rem 0.16rem 0 var(--color-ink);
}
.in.bad {
  border-color: var(--color-red);
  animation: dv-shake 0.36s ease;
}
@keyframes dv-shake {
  25% {
    transform: translateX(-0.4rem);
  }
  50% {
    transform: translateX(0.35rem);
  }
  75% {
    transform: translateX(-0.2rem);
  }
}
.err {
  min-height: 1.2em;
  color: var(--color-red);
}
.dvtoast {
  position: fixed;
  left: 50%;
  top: 0.8rem;
  z-index: 995;
  max-width: calc(100vw - 2rem);
  padding: 0.4rem 0.9rem;
  background: var(--color-ink);
  color: var(--color-card);
  text-align: center;
  transform: translateX(-50%);
  pointer-events: none;
}
.dvbadge {
  position: fixed;
  left: 50%;
  top: 0.15rem;
  transform: translateX(-50%);
  z-index: 995;
  padding: 0.05rem 0.4rem;
  background: var(--color-yellow);
  color: var(--on-yellow);
  font-size: 0.6rem;
  opacity: 0.85;
  pointer-events: none;
}
.dvt-enter-active,
.dvt-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.3s var(--ease-out);
}
.dvt-enter-from,
.dvt-leave-to {
  opacity: 0;
  transform: translate(-50%, -0.8rem);
}
</style>
