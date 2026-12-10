<script setup lang="ts">
// 「新功能：丟道具」公告的小動畫（v1.1.4 使用者要的，NewsDialog 在 NEWS.feature === 'toss' 時放這個）：
// 左邊是你的頭像，一樣一樣朝右邊的對手丟（番茄、愛心、草莓、星星），打中時爆開、對手換表情。
// 一輪 6 秒，全部用 CSS 動畫排好（只動 transform、opacity）；公告關掉就沒了。減少動態時只擺靜態的樣子。
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { reducedMotion } from '@/core/motion'
import { myLook } from '@/core/profile'
import { OPPONENTS } from '@/data/names'
import Avatar from './art/Avatar.vue'
import TossIcon from './toss/TossIcon.vue'

/** 每一格 1.5 秒丟一樣：splat＝會散開（汁液顏色），其他＝飄起來的小東西 */
const SHOTS = [
  { id: 'tomato', juice: 'var(--color-red)', mood: 'shock' },
  { id: 'heart', juice: '', mood: 'happy' },
  { id: 'strawberry', juice: '#ff4f86', mood: 'shock' },
  { id: 'star', juice: '', mood: 'happy' },
] as const
const SLOT = 1500
const foe = OPPONENTS[4]?.look ?? OPPONENTS[0].look
const mood = ref<'idle' | 'shock' | 'happy'>('idle')
const still = reducedMotion()
let timers: number[] = []
let loop = 0
function cycle() {
  SHOTS.forEach((s, i) => {
    // 飛過去約 0.36 秒打中（照 CSS 的 6%），表情維持到下一顆飛到之前
    timers.push(window.setTimeout(() => (mood.value = s.mood), i * SLOT + 380))
  })
}
onMounted(() => {
  if (still) {
    mood.value = 'shock'
    return
  }
  cycle()
  loop = window.setInterval(() => {
    timers.forEach((t) => window.clearTimeout(t))
    timers = []
    cycle()
  }, SLOT * SHOTS.length)
})
onBeforeUnmount(() => {
  window.clearInterval(loop)
  timers.forEach((t) => window.clearTimeout(t))
})
</script>

<template>
  <div class="stage" :class="{ still }" aria-hidden="true">
    <span class="av me"><Avatar :look="myLook()" /></span>
    <span class="av foe"><Avatar :look="foe" :mood="mood" /></span>
    <template v-for="(s, i) in SHOTS" :key="s.id">
      <!-- 飛過去的道具 -->
      <span class="fly" :style="{ '--d': `${i * SLOT}ms` }"><TossIcon :id="s.id" /></span>
      <!-- 打中：會散開的＝一攤汁＋噴出去的點；友善的＝往上飄三顆 -->
      <template v-if="s.juice">
        <span class="stain" :style="{ '--d': `${i * SLOT}ms`, '--c': s.juice }" />
        <span v-for="k in 6" :key="k" class="drop" :style="{ '--d': `${i * SLOT}ms`, '--c': s.juice, '--a': `${k * 60 - 20}deg` }" />
      </template>
      <template v-else>
        <span v-for="k in 3" :key="k" class="floaty" :style="{ '--d': `${i * SLOT}ms`, '--k': k }"><TossIcon :id="s.id" /></span>
      </template>
    </template>
  </div>
</template>

<style scoped>
/* 舞台：寬高用容器單位算位置（手機、平板一樣的比例） */
.stage {
  position: relative;
  container-type: size;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.av {
  position: absolute;
  bottom: 22cqh;
  width: min(42cqh, 26cqw);
  aspect-ratio: 1;
}
.av :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.me {
  left: 8cqw;
  animation: wind 1.5s ease-out infinite;
}
.foe {
  right: 8cqw;
}
/* 丟的時候往後縮一下 */
@keyframes wind {
  0% {
    transform: none;
  }
  10% {
    transform: translateX(-0.4rem) rotate(-6deg);
  }
  22% {
    transform: none;
  }
}
/* 道具：從你的頭像右上飛到對手頭像中間（容器寬 100cqw） */
.fly,
.floaty {
  position: absolute;
  width: min(20cqh, 13cqw);
  aspect-ratio: 1;
}
.fly {
  left: calc(8cqw + min(42cqh, 26cqw) * 0.7);
  bottom: calc(22cqh + min(42cqh, 26cqw) * 0.55);
  opacity: 0;
  animation: fly 6s linear infinite;
  animation-delay: var(--d);
}
@keyframes fly {
  0% {
    opacity: 0;
    transform: translate(0, 0) rotate(0deg) scale(0.8);
  }
  1% {
    opacity: 1;
  }
  6% {
    opacity: 1;
    transform: translate(calc(84cqw - min(42cqh, 26cqw) * 1.5), 0) rotate(300deg) scale(1.05);
  }
  7.5%,
  100% {
    opacity: 0;
    transform: translate(calc(84cqw - min(42cqh, 26cqw) * 1.5), 0) rotate(300deg) scale(1.6, 0.3);
  }
}
/* 汁液：對手臉上一攤，壓扁擴散、停一下、淡掉 */
.stain {
  position: absolute;
  right: calc(8cqw + min(42cqh, 26cqw) * 0.1);
  bottom: calc(22cqh + min(42cqh, 26cqw) * 0.2);
  width: calc(min(42cqh, 26cqw) * 0.8);
  aspect-ratio: 1.2;
  border: 0.12rem solid var(--color-ink);
  border-radius: 46% 54% 40% 60% / 55% 45% 58% 42%;
  background: var(--c);
  opacity: 0;
  animation: stain 6s ease-out infinite;
  animation-delay: var(--d);
}
@keyframes stain {
  0%,
  5.9% {
    opacity: 0;
    transform: scale(0.2, 0.1);
  }
  7% {
    opacity: 0.95;
    transform: scale(1.2, 0.8);
  }
  9% {
    opacity: 0.9;
    transform: scale(0.95, 1.05);
  }
  20% {
    opacity: 0.85;
    transform: translateY(0.3rem) scale(1);
  }
  24%,
  100% {
    opacity: 0;
    transform: translateY(0.6rem) scale(1);
  }
}
/* 噴出去的點 */
.drop {
  position: absolute;
  right: calc(8cqw + min(42cqh, 26cqw) * 0.45);
  bottom: calc(22cqh + min(42cqh, 26cqw) * 0.5);
  width: 0.55rem;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--c);
  opacity: 0;
  animation: drop 6s cubic-bezier(0.2, 0.7, 0.4, 1) infinite;
  animation-delay: var(--d);
}
@keyframes drop {
  0%,
  5.9% {
    opacity: 0;
    transform: rotate(var(--a)) translateX(0);
  }
  6.5% {
    opacity: 1;
  }
  14%,
  100% {
    opacity: 0;
    transform: rotate(var(--a)) translateX(min(22cqh, 16cqw)) scale(0.4);
  }
}
/* 友善的：三顆小的往上飄 */
.floaty {
  right: calc(8cqw + min(42cqh, 26cqw) * (0.1 + (var(--k) - 1) * 0.28));
  bottom: calc(22cqh + min(42cqh, 26cqw) * 0.6);
  width: min(13cqh, 8cqw);
  opacity: 0;
  animation: floaty 6s ease-out infinite;
  animation-delay: calc(var(--d) + (var(--k) - 1) * 70ms);
}
@keyframes floaty {
  0%,
  5.9% {
    opacity: 0;
    transform: translateY(0) scale(0.3);
  }
  7.5% {
    opacity: 1;
    transform: translateY(-1rem) scale(1.1);
  }
  20%,
  100% {
    opacity: 0;
    transform: translateY(-4.5rem) scale(0.8);
  }
}
/* 減少動態：停在番茄剛打中的樣子 */
.still * {
  animation: none !important;
}
.still .fly {
  display: none;
}
.still .stain:first-of-type {
  opacity: 0.9;
}
@media (prefers-reduced-motion: reduce) {
  .stage * {
    animation: none !important;
  }
}
</style>
