<script setup lang="ts">
// 一張牌（SVG 座標 70×100）：白底、黑框、圓角、右下實心陰影；點數用復古粗襯線字。
// 牌背：照裝備的牌背畫（CardBack.vue；v1.1.12 起用轉蛋抽，預設鈷藍網點）。只用紅、黑兩色分花色。
import { SUIT_PATHS, isRedSuit } from './suits'
import { equippedBack } from '@/core/gacha'
import CardBack from './CardBack.vue'

// side：左上角的小花色放在點數右邊（不放在點數下面）。牌疊得很密、只露出最上面一條時（蜘蛛接龍）也看得到花色
// backId／backTier：指定畫哪一種牌背（轉蛋頁預覽用）；沒給就用裝備的
withDefaults(defineProps<{ rank?: string; suit?: number; back?: boolean; shadow?: boolean; side?: boolean; backId?: string; backTier?: number }>(), { rank: 'A', suit: 3, shadow: true })
</script>

<template>
  <g class="obj">
    <rect v-if="shadow" x="3" y="3.5" width="70" height="100" rx="6" fill="var(--color-ink)" />
    <CardBack v-if="back" :id="backId ?? equippedBack.id" :tier="backTier ?? equippedBack.tier" />
    <template v-else>
      <rect x="0" y="0" width="70" height="100" rx="6" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2.2" />
      <text
        :x="rank === '10' ? 4.5 : 7"
        y="27"
        font-size="25"
        class="t-slab"
        :fill="isRedSuit(suit) ? 'var(--color-red)' : 'var(--color-ink)'"
        :textLength="rank === '10' ? 27 : undefined"
        lengthAdjust="spacingAndGlyphs"
      >
        {{ rank }}
      </text>
      <path :d="SUIT_PATHS[suit]" :fill="isRedSuit(suit) ? 'var(--color-red)' : 'var(--color-ink)'" :transform="side ? `translate(${rank === '10' ? 33.5 : 27.5} 7) scale(.72)` : 'translate(7.5 32) scale(.55)'" />
      <path :d="SUIT_PATHS[suit]" :fill="isRedSuit(suit) ? 'var(--color-red)' : 'var(--color-ink)'" transform="translate(30 53) scale(1.45)" />
    </template>
  </g>
</template>
