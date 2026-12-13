<script setup lang="ts">
// 扭蛋機（轉蛋頁、抽的全螢幕動畫共用）。用一般 HTML 疊出來、大小全用 em（外面設 font-size 決定多大），
// 每個會動的零件（把手、扭蛋、點數燈、硬幣、掉出來的扭蛋）都是獨立元素，動畫只動 transform、opacity，手機上才順。
// 機器上的點數燈＝這一抽還差幾點（亮的格數；一般 4 格、指定類別 5 格，v1.1.12）；抽的時候硬幣從燈飛進投幣口。
import { GACHA_CAP_COLORS as CAP_COLORS, GACHA_COST } from '@/data/gacha'
import { pipLeft } from './gachaPips'

const props = withDefaults(defineProps<{ pips: number; ready?: boolean; coins?: boolean; capColor?: string; cost?: number; lucky?: boolean }>(), { cost: GACHA_COST })

/** 玻璃罩裡的扭蛋（中心點 em、顏色、角度） */
const BALLS = [
  [2.6, 6.5, 0, 20], [4.8, 7.1, 1, -30], [7.0, 6.5, 2, 40], [1.9, 4.5, 3, 10], [4.0, 5.0, 2, -60],
  [6.1, 4.8, 0, 70], [7.9, 4.3, 1, -10], [3.0, 2.9, 1, 50], [5.2, 3.0, 3, -40], [7.0, 2.6, 0, 15],
].map(([x, y, c, r]) => ({ x, y, c: CAP_COLORS[c], r }))
/** 點數燈：左上角位置（em）；格數少的時候置中 */
const pipAt = (i: number) => ({ left: `${pipLeft(i, props.cost)}em`, top: '9.85em' })
</script>

<template>
  <div class="gm obj" :class="{ ready }">
    <div class="gm-shake">
      <!-- 玻璃罩 -->
      <div class="globe" />
      <div v-for="(b, i) in BALLS" :key="i" class="gm-ball" :style="{ left: `${b.x - 1.15}em`, top: `${b.y - 1.15}em`, rotate: `${b.r}deg` }">
        <span class="h t" :style="{ background: b.c }" /><span class="h b" />
      </div>
      <div class="glare" />
      <!-- 機身 -->
      <div class="neck" />
      <div class="body" />
      <div v-for="i in props.cost" :key="`p${i}`" class="gm-pip" :style="pipAt(i - 1)">
        <span class="lit" :class="{ on: i <= pips }" />
      </div>
      <div class="gm-slot" />
      <!-- 保底中：出口微微發金光（v1.2.3 使用者要的；不放一直跑的動畫） -->
      <div v-if="lucky" class="luck" />
      <div class="chute" :class="{ lucky }" />
      <div class="gm-knob">
        <span class="bar" />
      </div>
      <div class="gm-mcap" :style="{ '--cap': capColor ?? CAP_COLORS[0] }"><span class="h t" /><span class="h b" /></div>
      <template v-if="coins">
        <span v-for="i in props.cost" :key="`c${i}`" class="gm-coin" :style="{ left: `${pipLeft(i - 1, props.cost) + 0.075}em`, top: '9.62em' }" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.gm {
  position: relative;
  width: 10em;
  height: 14.2em;
}
.gm-shake {
  position: absolute;
  inset: 0;
  will-change: transform;
}
.gm-shake > * {
  position: absolute;
}
.globe {
  left: 0.2em;
  top: 0;
  width: 9.6em;
  height: 9.6em;
  border: 0.2em solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-card);
  box-shadow: 0.32em 0.32em 0 var(--color-ink);
}
.glare {
  left: 1.3em;
  top: 1.1em;
  width: 3em;
  height: 3em;
  border-top: 0.42em solid rgb(255 255 255 / 0.85);
  border-left: 0.42em solid transparent;
  border-radius: 50%;
  rotate: -18deg;
}
.gm-ball,
.gm-mcap {
  width: 2.3em;
  height: 2.3em;
  will-change: transform;
}
.h {
  position: absolute;
  left: 0;
  width: 100%;
  height: 50%;
  border: 0.13em solid var(--color-ink);
}
.h.t {
  top: 0;
  border-bottom-width: 0.07em;
  border-radius: 2.3em 2.3em 0 0;
}
.h.b {
  bottom: 0;
  border-top-width: 0.07em;
  border-radius: 0 0 2.3em 2.3em;
  background: var(--color-card);
}
.neck {
  left: 3.5em;
  top: 9.05em;
  width: 3em;
  height: 0.7em;
  background: var(--color-ink);
}
.body {
  left: 0.5em;
  top: 9.45em;
  width: 9em;
  height: 4.5em;
  border: 0.2em solid var(--color-ink);
  border-radius: 0.45em;
  background: var(--color-red);
  box-shadow: 0.32em 0.32em 0 var(--color-ink);
}
.gm-pip {
  width: 1.05em;
  height: 0.5em;
  border: 0.1em solid var(--color-ink);
  background: color-mix(in srgb, var(--color-ink) 70%, var(--color-red));
}
.lit {
  position: absolute;
  inset: 0;
  background: var(--color-yellow);
  opacity: 0;
  transition: opacity 0.3s;
}
.lit.on {
  opacity: 1;
}
.gm-slot {
  left: 7.75em;
  top: 9.72em;
  width: 0.42em;
  height: 0.78em;
  border-radius: 0.2em;
  background: var(--color-ink);
  box-shadow: 0 0 0 0.14em var(--color-yellow);
}
.luck {
  left: 4.6em;
  top: 10em;
  width: 5.3em;
  height: 4.3em;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgb(255 214 90 / 0.75), rgb(255 200 60 / 0.35) 55%, transparent);
}
.chute.lucky {
  background: radial-gradient(ellipse at 50% 35%, #ffd84d 0, #e8a417 30%, var(--color-ink) 75%);
  box-shadow: 0 0 0.3em 0.08em rgb(255 205 60 / 0.8);
}
.chute {
  left: 5.7em;
  top: 11.05em;
  width: 3.1em;
  height: 2.3em;
  border-radius: 0.45em 0.45em 0.2em 0.2em;
  background: var(--color-ink);
}
.gm-mcap {
  --cap: var(--color-red);
  left: 6.1em;
  top: 11.0em;
  opacity: 0;
}
.gm-mcap .h.t {
  background: var(--cap);
}
.gm-knob {
  left: 1.6em;
  top: 10.6em;
  width: 2.9em;
  height: 2.9em;
  border: 0.2em solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-yellow);
  will-change: transform;
}
.ready .gm-knob {
  box-shadow:
    0 0 0 0.18em var(--color-card),
    0 0 0 0.36em var(--color-ink);
}
.bar {
  position: absolute;
  left: 50%;
  top: 0.12em;
  width: 0.62em;
  height: calc(100% - 0.24em);
  margin-left: -0.31em;
  border: 0.15em solid var(--color-ink);
  border-radius: 0.3em;
  background: var(--color-card);
}
.gm-coin {
  width: 0.9em;
  height: 0.9em;
  border: 0.12em solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-yellow);
  opacity: 0;
  will-change: transform, opacity;
}
</style>
