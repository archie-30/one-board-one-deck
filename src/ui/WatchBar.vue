<script setup lang="ts">
// 觀賞電腦對戰的按鈕區（取代對局右下角原本的按鈕）：
// 暫停／繼續（大）、上一步（退一步並暫停）、速度（慢中快）。
// 暫停↔繼續換的時候：舊的圖示和字轉著縮小淡掉、新的同時轉進來彈一下；上一步按下去箭頭往左甩一下。
import { ref } from 'vue'
import { autoSpeed, type AutoSpeed } from '@/core/autoplay'
import { S } from '@/data/strings'
import Btn from './Btn.vue'
import Icon from './art/Icon.vue'
import Tabs from './Tabs.vue'

/** compact：接龍類右邊那一欄很矮，按鈕都用小的、上一步只放圖示、跟速度擠一排 */
defineProps<{ paused: boolean; canBack: boolean; done?: boolean; compact?: boolean }>()
const emit = defineEmits<{ toggle: []; back: [] }>()
const T = S.autoplay
/** 上一步的箭頭甩一下（每按一次重播） */
const kick = ref(0)
function back() {
  kick.value++
  emit('back')
}
</script>

<template>
  <div class="wb" :class="{ compact }">
    <Btn :tone="paused ? 'red' : 'ink'" :size="compact ? 'sm' : 'md'" block :disabled="done" @click="emit('toggle')">
      <span class="sw">
        <Transition name="wb-ic">
          <span :key="paused ? 'go' : 'stop'" class="it">
            <Icon :name="paused ? 'play' : 'pause'" class="ic" />
            <span>{{ paused ? T.resume : T.pause }}</span>
          </span>
        </Transition>
      </span>
    </Btn>
    <div v-if="!compact" class="row">
      <Btn size="sm" block :disabled="!canBack" @click="back">
        <span class="bk"><Icon :key="kick" name="stepBack" class="ic" :class="{ kick: kick > 0 }" />{{ T.back }}</span>
      </Btn>
    </div>
    <div class="spd">
      <Btn v-if="compact" class="bk-c" size="sm" :disabled="!canBack" :aria-label="T.back" :title="T.back" @click="back">
        <Icon :key="kick" name="stepBack" class="ic" :class="{ kick: kick > 0 }" />
      </Btn>
      <span v-else class="t-label">{{ T.speed }}</span>
      <Tabs even :choices="T.speeds" :value="autoSpeed" :aria-label="T.speed" @change="(v) => (autoSpeed = v as AutoSpeed)" />
    </div>
  </div>
</template>

<style scoped>
.wb {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 0.75rem;
  animation: wb-in 420ms var(--ease-back) both;
}
/* 暫停／繼續：兩組（圖示＋字）疊在同一格，換的時候同時進出，按鈕寬度不跳 */
.sw {
  display: grid;
  justify-items: center;
}
.it {
  display: inline-flex;
  grid-area: 1 / 1;
  align-items: center;
  gap: 0.45rem;
}
.ic {
  width: 1.05em;
  height: 1.05em;
  flex: none;
}
.wb-ic-enter-active {
  transition:
    transform 360ms var(--ease-back),
    opacity 200ms var(--ease-out);
}
.wb-ic-leave-active {
  transition:
    transform 220ms var(--ease-out),
    opacity 160ms var(--ease-out);
}
.wb-ic-enter-from {
  opacity: 0;
  transform: translateY(0.7em) scale(0.6) rotate(-12deg);
}
.wb-ic-leave-to {
  opacity: 0;
  transform: translateY(-0.6em) scale(0.6) rotate(12deg);
}
.compact {
  gap: 0.5rem;
}
.bk-c {
  flex: none;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.bk {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}
/* 上一步：箭頭往左甩一下 */
.kick {
  animation: wb-kick 360ms var(--ease-out);
}
.spd {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.spd > :last-child {
  flex: 1;
}
.spd :deep(.tab) {
  padding: 0.2rem 0.3rem;
  font-size: 0.72rem;
}
.spd .t-label {
  flex: none;
  white-space: nowrap;
  font-size: 0.6rem;
  color: var(--color-ink-2);
}
@keyframes wb-in {
  from {
    opacity: 0;
    transform: translateY(0.8rem);
  }
}
@keyframes wb-kick {
  35% {
    transform: translateX(-0.35rem) scale(1.15);
  }
}
@media (prefers-reduced-motion: reduce) {
  .wb,
  .kick {
    animation: none;
  }
  .wb-ic-enter-active,
  .wb-ic-leave-active {
    transition: none;
  }
}
</style>
