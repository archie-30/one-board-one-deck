<script setup lang="ts">
// 每日任務的進度（簡約：沒有框，兩行小字＋細進度線）：模式選單右上角、主畫面左下都用這個。
// 上面灰色小標「低 1・中以上 2・挑戰 3 · +100 經驗」（贏一場拿幾分），下面「每日積分」＋一分一段的進度線（3 分）；完成後小標換回「每日任務」、變綠、寫「已領取」。
// 進度線的顏色是外面給的 --tone（模式選單是分類色），沒給就用朱紅。
import { computed } from 'vue'
import { DAILY_GOAL, daily, dailyXp, refreshDaily } from '@/core/daily'
import { S } from '@/data/strings'

refreshDaily()
const done = computed(() => daily.wins >= DAILY_GOAL)
</script>

<template>
  <div class="daily" :class="{ done }" role="status" :aria-label="`${S.lobby.daily} ${Math.min(daily.wins, DAILY_GOAL)}/${DAILY_GOAL}`">
    <span class="dhead t-label">
      {{ done ? S.lobby.daily : S.lobby.dailyRule }}<span class="drw">{{ done ? S.lobby.dailyGot : S.lobby.dailyReward(dailyXp()) }}</span>
    </span>
    <span class="drow">
      <span class="dg t-black">{{ done ? S.lobby.dailyDone : S.lobby.dailyGoal(DAILY_GOAL) }}</span>
      <span class="pips">
        <i v-for="n in DAILY_GOAL" :key="n" :class="{ on: n <= daily.wins }" />
      </span>
    </span>
  </div>
</template>

<style scoped>
/* 每日任務：簡約，沒有框、沒有底色；上面灰色小標＋獎勵，下面目標＋細進度線 */
.daily {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.28rem;
  min-width: 0;
  height: 2.5rem;
  white-space: nowrap;
}
.daily .dhead {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--color-ink-3);
  font-size: 0.6rem;
  line-height: 1;
}
.daily .drw {
  color: var(--color-ink-2);
}
.daily .drw::before {
  content: '·';
  margin-right: 0.4rem;
  color: var(--color-ink-3);
}
.daily .drow {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
.daily .dg {
  font-size: 0.85rem;
  line-height: 1;
}
/* 細進度線：贏一場亮一段 */
.daily .pips {
  display: flex;
  gap: 0.2rem;
}
.daily .pips i {
  width: 1rem;
  height: 0.22rem;
  border-radius: 0.11rem;
  background: var(--color-line);
  background: color-mix(in srgb, var(--color-ink) 14%, transparent);
  transition: background-color 0.3s ease;
}
.daily .pips i.on {
  background: var(--tone, var(--color-red));
}
.daily.done .pips i.on {
  background: var(--color-green);
}
.daily.done .drw {
  color: var(--color-ink-3);
}
/* 窄螢幕或在房間裡（右上角按鈕比較寬）：拿掉獎勵 */
@media (max-width: 820px) {
  .daily.inroom .drw {
    display: none;
  }
}
@media (max-width: 700px) {
  .daily .drw {
    display: none;
  }
}
</style>
