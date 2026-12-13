<script setup lang="ts">
// 牌背（SVG 座標 70×100，畫在 Card.vue 的 <g> 裡）：classic 是原本的鈷藍網點，其他 10 種用轉蛋抽（v1.1.12）。
// 閃亮（tier 2）：內框多一圈金線、角落一顆小亮點，牌飛出去時一道淡淡的光掃過去（cb-sheen，cardStage 的 move 叫它動；
// 不常駐、不閃爍，免得光害）。
import { onMounted, ref, useId } from 'vue'
import { shineBack } from './cardShine'

const props = withDefaults(defineProps<{ id?: string; tier?: number }>(), { id: 'classic', tier: 1 })
const uid = useId()
const p = (n: string) => `${n}${uid}`
/** 星空、月夜的小星星（位置固定） */
const STARS = [
  [14, 16, 1.4],
  [52, 12, 1.1],
  [58, 30, 1.6],
  [12, 44, 1.2],
  [22, 78, 1.5],
  [56, 70, 1.2],
  [46, 88, 1.4],
  [30, 24, 0.9],
  [40, 62, 0.9],
  [16, 62, 0.8],
]
const star = (cx: number, cy: number, r: number) => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? r * 0.45 : r
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`)
  }
  return pts.join(' ')
}
const sheen = ref<SVGElement>()
// 一出現（發牌、換牌背）就掃一次光
onMounted(() => shineBack(sheen.value, Math.random() * 300))
const RAYS = Array.from({ length: 12 }, (_, i) => i * 30)
</script>

<template>
  <g class="cback" :data-back="props.id">
    <defs>
      <clipPath :id="p('c')"><rect x="0" y="0" width="70" height="100" rx="6" /></clipPath>
      <pattern :id="p('dots')" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2.5" cy="2.5" r="0.9" fill="rgb(251 248 241 / .35)" />
      </pattern>
      <pattern :id="p('str')" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="3.4" height="8" fill="rgb(251 248 241 / .3)" />
      </pattern>
      <pattern :id="p('chk')" width="10" height="10" patternUnits="userSpaceOnUse">
        <rect width="5" height="5" fill="var(--color-ink)" opacity=".85" />
        <rect x="5" y="5" width="5" height="5" fill="var(--color-ink)" opacity=".85" />
      </pattern>
      <pattern :id="p('wav')" width="16" height="9" patternUnits="userSpaceOnUse">
        <path d="M0 6q4-5 8 0t8 0" fill="none" stroke="rgb(251 248 241 / .45)" stroke-width="1.6" />
      </pattern>
      <pattern :id="p('grd')" width="7" height="7" patternUnits="userSpaceOnUse">
        <path d="M0 .6h7M.6 0v7" stroke="rgb(251 248 241 / .4)" stroke-width="1.1" />
      </pattern>
      <pattern :id="p('arg')" width="20" height="28" patternUnits="userSpaceOnUse">
        <path d="M10 0 20 14 10 28 0 14z" fill="var(--color-blue)" opacity=".75" />
        <path d="M0 0 20 28M20 0 0 28" stroke="rgb(251 248 241 / .55)" stroke-width=".8" stroke-dasharray="2 2" />
      </pattern>
      <pattern :id="p('pol')" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="3.5" cy="3.5" r="2.6" fill="var(--color-red)" />
        <circle cx="10.5" cy="10.5" r="2.6" fill="var(--color-red)" />
      </pattern>
      <pattern :id="p('chv')" width="14" height="10" patternUnits="userSpaceOnUse">
        <path d="M0 7 7 1l7 6" fill="none" stroke="rgb(251 248 241 / .55)" stroke-width="2.4" />
      </pattern>
      <linearGradient :id="p('sh')" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0" />
        <stop offset=".5" stop-color="#fff" stop-opacity=".55" />
        <stop offset="1" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
    </defs>

    <!-- classic：原本的鈷藍網點 -->
    <template v-if="props.id === 'stripes'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-red)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('str')})`" />
      <path d="M35 36 49 50 35 64 21 50z" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2" />
      <path d="M35 44 41 50 35 56 29 50z" fill="var(--color-ink)" />
    </template>
    <template v-else-if="props.id === 'checker'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-yellow)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('chk')})`" opacity=".22" />
      <circle cx="35" cy="50" r="13" fill="var(--color-ink)" stroke="var(--color-ink)" stroke-width="2" />
      <circle cx="35" cy="50" r="7" fill="var(--color-card)" />
    </template>
    <template v-else-if="props.id === 'sun'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-yellow)" />
      <g :clip-path="`url(#${p('c')})`">
        <path v-for="a in RAYS" :key="a" d="M35 50 30 -40h10z" fill="var(--color-red)" opacity=".22" :transform="`rotate(${a} 35 50)`" />
      </g>
      <circle cx="35" cy="50" r="13" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="2" />
      <circle cx="31" cy="46" r="3" fill="var(--color-card)" opacity=".6" />
    </template>
    <template v-else-if="props.id === 'waves'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-blue)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('wav')})`" />
      <circle cx="35" cy="50" r="11" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2" />
      <path d="M27 52q4-5 8 0t8 0" fill="none" stroke="var(--color-blue)" stroke-width="2.4" stroke-linecap="round" />
    </template>
    <template v-else-if="props.id === 'night'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-ink)" />
      <polygon v-for="(s, i) in STARS" :key="i" :points="star(s[0], s[1], s[2] * 1.6)" fill="var(--color-yellow)" opacity=".85" />
      <polygon :points="star(35, 50, 13)" fill="var(--color-yellow)" stroke="var(--color-card)" stroke-width="1.6" stroke-linejoin="round" />
    </template>
    <template v-else-if="props.id === 'grid'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-green, #3a8f4a)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('grd')})`" />
      <rect x="26" y="41" width="18" height="18" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2" transform="rotate(45 35 50)" />
      <circle cx="35" cy="50" r="3.4" fill="var(--color-green, #3a8f4a)" />
    </template>
    <template v-else-if="props.id === 'argyle'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-red)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('arg')})`" />
    </template>
    <template v-else-if="props.id === 'polka'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-card)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('pol')})`" opacity=".85" />
      <rect x="6" y="6" width="58" height="88" rx="3" fill="none" stroke="var(--color-ink)" stroke-width="1.4" />
    </template>
    <template v-else-if="props.id === 'chevron'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-blue)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('chv')})`" />
      <rect x="23" y="40" width="24" height="20" rx="3" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="2" />
      <path d="M28 53l7-6 7 6" fill="none" stroke="var(--color-ink)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </template>
    <template v-else-if="props.id === 'moon'">
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-blue)" />
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-ink)" opacity=".45" />
      <circle v-for="(s, i) in STARS" :key="i" :cx="s[0]" :cy="s[1]" :r="s[2] * 0.7" fill="var(--color-card)" opacity=".75" />
      <path d="M41 36a15 15 0 1 0 0 28 12 12 0 1 1 0-28z" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="1.8" />
    </template>
    <template v-else>
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-blue)" />
      <rect x="6" y="6" width="58" height="88" rx="3" :fill="`url(#${p('dots')})`" />
      <circle cx="35" cy="50" r="13" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2" />
      <circle cx="35" cy="50" r="5.5" fill="var(--color-red)" />
    </template>

    <!-- 閃亮：金色內框＋角落小亮點＋飛出去時一道光掃過去 -->
    <template v-if="props.tier >= 2">
      <rect x="3.6" y="3.6" width="62.8" height="92.8" rx="4" fill="none" stroke="var(--color-yellow)" stroke-width="1.4" />
      <rect x="5.4" y="5.4" width="59.2" height="89.2" rx="3" fill="none" stroke="var(--color-card)" stroke-width=".6" opacity=".8" />
      <path d="M58 9l1.1 2.9 2.9 1.1-2.9 1.1L58 17l-1.1-2.9L54 13l2.9-1.1z" fill="var(--color-card)" stroke="var(--color-yellow)" stroke-width=".5" />
      <g :clip-path="`url(#${p('c')})`">
        <g transform="rotate(20 35 50)"><rect ref="sheen" class="cb-sheen" x="-40" y="-20" width="34" height="140" :fill="`url(#${p('sh')})`" /></g>
      </g>
    </template>
    <rect x="0" y="0" width="70" height="100" rx="6" fill="none" stroke="var(--color-ink)" stroke-width="2.2" />
  </g>
</template>

<style scoped>
.cb-sheen {
  opacity: 0;
}
</style>
