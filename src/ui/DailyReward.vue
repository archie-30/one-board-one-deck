<script setup lang="ts">
// 每日任務完成時的領獎動畫（App 層，UnlockDialog 在完成任務那一局用它取代一般的「+N 經驗」）：
// 小卡從上面掉下來 → 前面的格子先亮著、最後一格「啪」一下亮起來＋彩色碎片 → 獎勵「+100 經驗・+1 點」蓋章 →
// 變成「已領取」→ 下面一行這局總共拿到多少經驗。整個不吃點擊。
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { playSound } from '@/core/audio'
import { DAILY_GOAL } from '@/core/daily'
import { S } from '@/data/strings'
import { DAILY_GACHA } from '@/data/profile'

const props = defineProps<{ xp: number; bonus: number }>()
const stage = ref(0) // 0 進場、1 最後一格亮、2 蓋章、3 已領取
const timers: number[] = []
const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))
const BITS = Array.from({ length: 12 }, (_, i) => ({
  a: i * 30 + ((i * 47) % 17),
  d: 1.6 + ((i * 7) % 5) * 0.28,
  c: ['var(--color-yellow)', 'var(--color-red)', 'var(--color-blue)'][i % 3],
}))
onMounted(() => {
  at(420, () => {
    stage.value = 1
    playSound('correct')
  })
  at(900, () => (stage.value = 2))
  at(1900, () => (stage.value = 3))
})
onBeforeUnmount(() => timers.forEach((t) => window.clearTimeout(t)))
</script>

<template>
  <div class="dr" role="status" :aria-label="S.profile.dailyGain(props.bonus)">
    <div class="card">
      <span class="tag t-label">{{ S.lobby.daily }}</span>
      <span class="body">
        <span class="goal t-black">{{ stage >= 1 ? S.lobby.dailyDone : S.lobby.dailyGoal(DAILY_GOAL) }}</span>
        <span class="pips">
          <i v-for="n in DAILY_GOAL" :key="n" :class="{ on: n < DAILY_GOAL || stage >= 1, last: n === DAILY_GOAL }">
            <template v-if="n === DAILY_GOAL && stage >= 1">
              <b v-for="(p, k) in BITS" :key="k" :style="{ '--a': p.a + 'deg', '--d': p.d + 'rem', background: p.c }" />
            </template>
          </i>
        </span>
      </span>
      <span class="rw t-black" :class="{ show: stage >= 2, got: stage >= 3 }">
        <span class="rwin">
          <Transition name="rwf" mode="out-in">
            <span :key="stage >= 3 ? 'g' : 'r'">{{ stage >= 3 ? S.lobby.dailyGot : S.lobby.dailyReward(props.bonus, DAILY_GACHA) }}</span>
          </Transition>
        </span>
      </span>
    </div>
    <span class="total t-black" :class="{ show: stage >= 3 }">{{ S.profile.gain(props.xp) }}</span>
  </div>
</template>

<style scoped>
.dr {
  position: fixed;
  top: 0.7rem;
  left: 50%;
  z-index: 950;
  translate: -50% 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  pointer-events: none;
  animation: dr-in 480ms var(--ease-back) backwards;
}
.card {
  display: flex;
  align-items: stretch;
  height: 2.8rem;
  border: 0.13rem solid var(--color-ink);
  background: var(--color-paper);
  box-shadow: 0.2rem 0.2rem 0 var(--color-ink);
}
.tag {
  display: flex;
  align-items: center;
  padding: 0 0.55rem;
  background: var(--color-red);
  color: var(--on-accent);
  font-size: 0.66rem;
  border-right: 0.13rem solid var(--color-ink);
}
.body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.22rem;
  padding: 0 0.7rem;
}
.goal {
  min-width: 5.4rem;
  font-size: 0.8rem;
  line-height: 1;
  white-space: nowrap;
}
.pips {
  display: flex;
  gap: 0.2rem;
}
.pips i {
  position: relative;
  width: 0.8rem;
  height: 0.55rem;
  border: 0.1rem solid var(--color-ink);
  background: var(--color-paper-2);
  transition: background 200ms ease;
}
.pips i.on {
  background: var(--color-green);
}
.pips i.last.on {
  animation: pip-pop 420ms var(--ease-back);
}
.pips b {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0.32rem;
  height: 0.32rem;
  margin: -0.16rem;
  border: 0.06rem solid var(--color-ink);
  animation: bit 640ms cubic-bezier(0.2, 0.7, 0.3, 1) both;
}
.rw {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 5.6rem;
  padding: 0 0.7rem;
  border-left: 0.13rem dashed var(--color-ink);
  background: var(--color-yellow);
  color: var(--on-yellow);
  font-size: 0.85rem;
  white-space: nowrap;
  transition: background 300ms ease;
}
.rw.got {
  background: var(--color-paper-2);
  color: var(--color-ink);
}
.rwin {
  display: inline-block;
  opacity: 0;
}
.rw.show .rwin {
  opacity: 1;
  animation: stamp 420ms cubic-bezier(0.3, 1.4, 0.5, 1) both;
}
.total {
  border: 0.13rem solid var(--color-ink);
  background: var(--color-yellow);
  color: var(--on-yellow);
  box-shadow: 0.15rem 0.15rem 0 var(--color-ink);
  padding: 0.05rem 0.6rem;
  font-size: 0.8rem;
  opacity: 0;
  transform: translateY(-0.5rem);
  transition:
    opacity 220ms ease,
    transform 360ms var(--ease-back);
}
.total.show {
  opacity: 1;
  transform: none;
}
.rwf-enter-active,
.rwf-leave-active {
  transition:
    opacity 160ms ease,
    transform 200ms ease;
}
.rwf-enter-from {
  opacity: 0;
  transform: translateY(0.5rem);
}
.rwf-leave-to {
  opacity: 0;
  transform: translateY(-0.5rem);
}
@keyframes dr-in {
  from {
    opacity: 0;
    transform: translateY(-2.5rem) rotate(-3deg);
  }
}
@keyframes pip-pop {
  0% {
    transform: scale(0.4);
  }
  60% {
    transform: scale(1.5);
  }
}
@keyframes bit {
  0% {
    transform: rotate(var(--a)) translateX(0) scale(1);
    opacity: 1;
  }
  100% {
    transform: rotate(var(--a)) translateX(var(--d)) rotate(200deg) scale(0.4);
    opacity: 0;
  }
}
@keyframes stamp {
  0% {
    transform: scale(2.4) rotate(-12deg);
    opacity: 0;
  }
  60% {
    opacity: 1;
  }
  100% {
    transform: scale(1) rotate(-3deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .dr,
  .pips i.last.on,
  .pips b,
  .rw.show .rwin {
    animation: none;
  }
  .pips b {
    display: none;
  }
}
</style>
