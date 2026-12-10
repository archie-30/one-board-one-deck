<script setup lang="ts">
// 丟的道具的圖：平面插畫風（墨黑框、紙色亮點），跟遊戲的畫風一樣；不用表情符號（各家手機畫得不一樣）。
defineProps<{ id: string }>()
</script>

<template>
  <svg class="obj toss-ic" viewBox="0 0 40 40" aria-hidden="true" stroke="var(--color-ink)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">
    <template v-if="id === 'tomato' || id === 'goldtomato'">
      <circle cx="20" cy="22" r="13" :fill="id === 'goldtomato' ? 'var(--color-yellow)' : 'var(--color-red)'" />
      <path d="M13 11l4 3 3-5 3 5 4-3-2 5h-10z" fill="var(--color-green, #3a8f4a)" />
      <ellipse cx="14" cy="19" rx="3" ry="2" fill="var(--color-card)" stroke="none" opacity=".7" />
      <path v-if="id === 'goldtomato'" d="M31 7l1.2 2.8 2.8 1.2-2.8 1.2L31 15l-1.2-2.8L27 11l2.8-1.2z" fill="var(--color-card)" stroke-width="1.4" />
    </template>
    <path v-else-if="id === 'heart'" d="M20 33 7 20a7.5 7.5 0 0 1 13-8 7.5 7.5 0 0 1 13 8z" fill="var(--color-red)" />
    <path v-else-if="id === 'star'" d="M20 5l4.4 9.2 10 1.3-7.3 7 1.8 9.9L20 27.6l-8.9 4.8 1.8-9.9-7.3-7 10-1.3z" fill="var(--color-yellow)" />
    <template v-else-if="id === 'banana'">
      <path d="M8 12c2 14 14 21 26 15-1 4-6 7-12 7C12 34 6 24 8 12z" fill="var(--color-yellow)" />
      <path d="M8 12l-1-4 3 1z" fill="var(--color-ink)" />
    </template>
    <template v-else-if="id === 'egg'">
      <path d="M20 5c7 0 12 11 12 18a12 12 0 0 1-24 0C8 16 13 5 20 5z" fill="var(--color-card)" />
      <ellipse cx="15" cy="17" rx="2.2" ry="3.2" fill="var(--color-ink)" stroke="none" opacity=".12" />
    </template>
    <template v-else-if="id === 'bouquet'">
      <path d="M14 22l6 14 6-14z" fill="var(--color-blue)" />
      <circle cx="14" cy="16" r="5" fill="var(--color-red)" />
      <circle cx="26" cy="16" r="5" fill="var(--color-yellow)" />
      <circle cx="20" cy="10" r="5" fill="var(--color-card)" />
    </template>
    <template v-else-if="id === 'watermelon'">
      <path d="M5 16a15 15 0 0 0 30 0z" fill="var(--color-green, #3a8f4a)" />
      <path d="M8 16a12 12 0 0 0 24 0z" fill="var(--color-red)" stroke-width="1.6" />
      <g fill="var(--color-ink)" stroke="none"><circle cx="15" cy="21" r="1.2" /><circle cx="20" cy="24" r="1.2" /><circle cx="25" cy="21" r="1.2" /></g>
    </template>
    <template v-else-if="id === 'popper'">
      <path d="M8 34l6-18 10 10z" fill="var(--color-red)" />
      <g stroke-width="2"><path d="M22 12l3-6" stroke="var(--color-blue)" /><path d="M27 16l6-3" stroke="var(--color-red)" /><path d="M26 9l2-2" stroke="var(--color-yellow)" /></g>
      <circle cx="31" cy="7" r="2" fill="var(--color-yellow)" />
    </template>
    <template v-else-if="id === 'grapes'">
      <g fill="var(--color-blue)">
        <circle cx="15" cy="15" r="5" /><circle cx="25" cy="15" r="5" /><circle cx="20" cy="23" r="5" /><circle cx="12" cy="24" r="4.4" /><circle cx="28" cy="24" r="4.4" /><circle cx="20" cy="31" r="4.4" />
      </g>
      <path d="M20 10V5l4-1" fill="none" />
    </template>
    <template v-else-if="id === 'trophy'">
      <path d="M12 6h16v8a8 8 0 0 1-16 0z" fill="var(--color-yellow)" />
      <path d="M12 9H7a5 5 0 0 0 6 7M28 9h5a5 5 0 0 1-6 7" fill="none" />
      <path d="M18 22h4v6h-4zM12 28h16v6H12z" fill="var(--color-yellow)" />
    </template>
    <template v-else-if="id === 'lemon'">
      <path d="M6 20c3-9 25-9 28 0-3 9-25 9-28 0z" fill="var(--color-yellow)" />
      <path d="M4 20h3M33 20h3" />
    </template>
    <template v-else-if="id === 'balloon'">
      <path d="M20 4c7 0 11 6 11 12 0 7-6 12-11 13-5-1-11-6-11-13 0-6 4-12 11-12z" fill="var(--color-red)" />
      <path d="M18 29l2 3 2-3z" fill="var(--color-red)" stroke-width="1.6" />
      <path d="M20 32c-3 3 3 4 0 7" fill="none" stroke-width="1.6" />
      <ellipse cx="15" cy="12" rx="2" ry="3" fill="var(--color-card)" stroke="none" opacity=".7" />
    </template>
    <template v-else-if="id === 'cake'">
      <path d="M7 20h26v13H7z" fill="var(--color-card)" />
      <path d="M7 20h26v4c-3 3-5-1-8 1s-5-2-8 0-5-1-10 0z" fill="var(--color-red)" stroke-width="1.6" />
      <path d="M20 9v8" stroke-width="2.6" />
      <path d="M20 4c2 2 2 4 0 5-2-1-2-3 0-5z" fill="var(--color-yellow)" stroke-width="1.4" />
    </template>
    <template v-else-if="id === 'fireworks'">
      <g stroke-width="2.4">
        <path d="M20 20V6M20 20l10-10M20 20h14M20 20l10 10M20 20v14M20 20l-10 10M20 20H6M20 20 10 10" stroke="var(--color-red)" />
      </g>
      <circle cx="20" cy="20" r="4" fill="var(--color-yellow)" />
    </template>
    <template v-else-if="id === 'pineapple'">
      <path d="M20 4l3 7 5-4-2 8h-12l-2-8 5 4z" fill="var(--color-green, #3a8f4a)" />
      <ellipse cx="20" cy="25" rx="10" ry="12" fill="var(--color-yellow)" />
      <path d="M13 19l14 12M27 19 13 31" fill="none" stroke-width="1.4" opacity=".6" />
    </template>
    <template v-else-if="id === 'profile'">
      <circle cx="20" cy="15" r="7" fill="var(--color-card)" />
      <path d="M7 34c1-8 7-11 13-11s12 3 13 11z" fill="var(--color-card)" />
    </template>
  </svg>
</template>

<style scoped>
.toss-ic {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
</style>
