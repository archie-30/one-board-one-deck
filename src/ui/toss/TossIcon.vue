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
      <path d="M8 16a12 12 0 0 0 24 0z" fill="#ff6f86" stroke-width="1.6" />
      <g fill="var(--color-ink)" stroke="none"><circle cx="15" cy="21" r="1.2" /><circle cx="20" cy="24" r="1.2" /><circle cx="25" cy="21" r="1.2" /></g>
    </template>
    <template v-else-if="id === 'popper'">
      <path d="M8 34l6-18 10 10z" fill="var(--color-red)" />
      <g stroke-width="2"><path d="M22 12l3-6" stroke="var(--color-blue)" /><path d="M27 16l6-3" stroke="var(--color-red)" /><path d="M26 9l2-2" stroke="var(--color-yellow)" /></g>
      <circle cx="31" cy="7" r="2" fill="var(--color-yellow)" />
    </template>
    <template v-else-if="id === 'grapes'">
      <g fill="#8150c4">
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
      <path d="M6 20c3-9 25-9 28 0-3 9-25 9-28 0z" fill="#e4ef5a" />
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
      <path d="M7 20h26v4c-3 3-5-1-8 1s-5-2-8 0-5-1-10 0z" fill="#8a4b2a" stroke-width="1.6" />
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
    <template v-else-if="id === 'thumbsup'">
      <path d="M8 18h6v16H8z" fill="var(--color-blue)" />
      <path d="M14 19l5-12c3 0 4 2 3 6l-1 4h9c2 0 3 2 2 4l-3 10c-1 2-2 3-4 3H14z" fill="var(--color-yellow)" />
    </template>
    <template v-else-if="id === 'strawberry'">
      <path d="M8 15c0-4 24-4 24 0 0 9-7 19-12 20C15 34 8 24 8 15z" fill="#ff4f86" />
      <path d="M11 13l4-5 5 3 5-3 4 5-9 2z" fill="var(--color-green, #3a8f4a)" />
      <g fill="var(--color-yellow)" stroke="none"><circle cx="15" cy="20" r="1.1" /><circle cx="22" cy="19" r="1.1" /><circle cx="18" cy="25" r="1.1" /><circle cx="25" cy="25" r="1.1" /><circle cx="20" cy="30" r="1.1" /></g>
    </template>
    <template v-else-if="id === 'rose'">
      <path d="M20 22v13M20 29c-4-1-6-4-6-6 3 0 5 2 6 6z" fill="var(--color-green, #3a8f4a)" />
      <path d="M11 11c2-6 16-6 18 0 1 7-4 11-9 11s-10-4-9-11z" fill="var(--color-red)" />
      <path d="M15 12c2 3 8 3 10 0M17 8c1 3 5 3 6 0" fill="none" stroke-width="1.6" />
    </template>
    <template v-else-if="id === 'orange'">
      <circle cx="20" cy="22" r="13" fill="#ff9426" />
      <path d="M20 9c1-3 4-4 7-3-1 3-4 4-7 3z" fill="var(--color-green, #3a8f4a)" stroke-width="1.6" />
      <g fill="var(--color-ink)" stroke="none" opacity=".25"><circle cx="25" cy="26" r="1" /><circle cx="15" cy="28" r="1" /><circle cx="27" cy="19" r="1" /></g>
      <ellipse cx="14" cy="18" rx="3" ry="2" fill="var(--color-card)" stroke="none" opacity=".7" />
    </template>
    <template v-else-if="id === 'gift'">
      <path d="M7 16h26v6H7zM9 22h22v12H9z" fill="var(--color-red)" />
      <path d="M17 16h6v18h-6z" fill="var(--color-yellow)" stroke-width="1.6" />
      <path d="M20 16c-4-8-11-5-8 0zM20 16c4-8 11-5 8 0z" fill="var(--color-yellow)" stroke-width="1.8" />
    </template>
    <template v-else-if="id === 'cherry'">
      <path d="M13 26c3-9 6-16 13-20M27 26c-1-8-1-14-1-20" fill="none" stroke="var(--color-green, #3a8f4a)" stroke-width="2.4" />
      <path d="M26 6c-4 0-7 2-8 5 4 0 7-2 8-5z" fill="var(--color-green, #3a8f4a)" stroke-width="1.6" />
      <circle cx="13" cy="28" r="6" fill="#b5173b" />
      <circle cx="27" cy="28" r="6" fill="#b5173b" />
      <circle cx="11" cy="26" r="1.5" fill="var(--color-card)" stroke="none" opacity=".75" />
      <circle cx="25" cy="26" r="1.5" fill="var(--color-card)" stroke="none" opacity=".75" />
    </template>
    <template v-else-if="id === 'coffee'">
      <path d="M8 15h20v10a9 9 0 0 1-9 9h-2a9 9 0 0 1-9-9z" fill="var(--color-card)" />
      <path d="M28 18h2a4 4 0 0 1 0 8h-3" fill="none" />
      <path d="M18 27l-3.5-3.5a2.2 2.2 0 0 1 3.5-2.7 2.2 2.2 0 0 1 3.5 2.7z" fill="var(--color-red)" stroke-width="1.4" />
      <path d="M14 11c-2-2 2-4 0-6M20 11c-2-2 2-4 0-6" fill="none" stroke-width="1.8" opacity=".55" />
    </template>
    <template v-else-if="id === 'music'">
      <path d="M15 28V9l16-4v19" fill="none" stroke-width="2.6" />
      <path d="M15 12l16-4" stroke-width="5" />
      <ellipse cx="11" cy="29" rx="5" ry="4" fill="var(--color-blue)" />
      <ellipse cx="27" cy="25" rx="5" ry="4" fill="var(--color-blue)" />
    </template>
    <template v-else-if="id === 'peach'">
      <path d="M20 10c9-3 15 5 13 13-2 8-8 12-13 12S9 31 7 23C5 15 11 7 20 10z" fill="#ffab8a" />
      <path d="M20 11c-2 6-2 14 1 23" fill="none" stroke-width="1.6" opacity=".6" />
      <path d="M20 10c2-4 6-6 10-5-2 4-6 5-10 5z" fill="var(--color-green, #3a8f4a)" stroke-width="1.6" />
      <ellipse cx="13" cy="18" rx="3" ry="2" fill="var(--color-card)" stroke="none" opacity=".6" />
    </template>
    <template v-else-if="id === 'rainbow'">
      <path d="M4 30a16 16 0 0 1 32 0h-5a11 11 0 0 0-22 0z" fill="var(--color-red)" />
      <path d="M9 30a11 11 0 0 1 22 0h-4a7 7 0 0 0-14 0z" fill="var(--color-yellow)" stroke-width="1.6" />
      <path d="M13 30a7 7 0 0 1 14 0h-4a3 3 0 0 0-6 0z" fill="var(--color-blue)" stroke-width="1.6" />
      <ellipse cx="7" cy="31" rx="5" ry="3" fill="var(--color-card)" />
      <ellipse cx="33" cy="31" rx="5" ry="3" fill="var(--color-card)" />
    </template>
    <template v-else-if="id === 'durian'">
      <ellipse cx="20" cy="22" rx="13" ry="12" fill="#bccf4c" />
      <path d="M8 18l-3-2 4-1M10 11l-1-4 4 2M17 9l1-4 3 4M25 9l3-3v4M31 13l4-1-2 4M33 21l3 2-4 1M31 30l2 3-4-1M22 34l-1 3-2-3M13 33l-3 2 1-4M8 27l-4 1 3-3" fill="none" stroke-width="1.8" />
      <path d="M13 17l3 3M24 16l3 3M17 26l3 3M27 25l-2 3" fill="none" stroke-width="1.4" opacity=".5" />
    </template>
    <template v-else-if="id === 'medal'">
      <path d="M12 4h6l4 12h-6zM28 4h-6l-4 12h6z" fill="var(--color-blue)" stroke-width="1.8" />
      <circle cx="20" cy="25" r="10" fill="var(--color-yellow)" />
      <path d="M20 19l1.8 3.7 4 .5-2.9 2.8.7 4-3.6-2-3.6 2 .7-4-2.9-2.8 4-.5z" fill="var(--color-card)" stroke-width="1.4" />
    </template>
    <template v-else-if="id === 'pie'">
      <path d="M5 22h30l-3 10H8z" fill="#d99a52" />
      <path d="M6 22c0-8 7-12 14-12s14 4 14 12c-3 2-4-1-7 1s-4-2-7 0-4-2-7 0-4-1-7-1z" fill="var(--color-card)" />
      <circle cx="20" cy="9" r="3" fill="var(--color-red)" />
    </template>
    <template v-else-if="id === 'gem'">
      <path d="M11 8h18l6 9-15 18L5 17z" fill="var(--color-blue)" />
      <path d="M5 17h30M15 8l-3 9 8 18 8-18-3-9" fill="none" stroke-width="1.6" />
      <path d="M14 11l-2 5" stroke="var(--color-card)" stroke-width="2" opacity=".8" />
    </template>
    <template v-else-if="id === 'kiwi'">
      <circle cx="20" cy="20" r="14" fill="#8a6a3a" />
      <circle cx="20" cy="20" r="11" fill="#5fb83a" stroke-width="1.4" />
      <ellipse cx="20" cy="20" rx="4" ry="3.2" fill="#f2f7c8" stroke="none" />
      <g fill="var(--color-ink)" stroke="none">
        <circle cx="20" cy="13.5" r="1" /><circle cx="25.5" cy="16" r="1" /><circle cx="26.5" cy="22" r="1" /><circle cx="22.5" cy="26.5" r="1" />
        <circle cx="16.5" cy="26.5" r="1" /><circle cx="13.5" cy="22" r="1" /><circle cx="14.5" cy="16" r="1" />
      </g>
    </template>
    <template v-else-if="id === 'blueberry'">
      <path d="M20 9c0-3 3-5 6-5-1 3-3 5-6 5z" fill="var(--color-green, #3a8f4a)" stroke-width="1.6" />
      <circle cx="13" cy="25" r="8" fill="#3b55d6" />
      <circle cx="27" cy="25" r="8" fill="#3b55d6" />
      <circle cx="20" cy="16" r="7.5" fill="#3b55d6" />
      <g fill="none" stroke-width="1.4"><path d="M18.5 14.5l3 3M21.5 14.5l-3 3" /><path d="M11.5 23.5l3 3M14.5 23.5l-3 3" /><path d="M25.5 23.5l3 3M28.5 23.5l-3 3" /></g>
      <ellipse cx="16" cy="13" rx="2" ry="1.4" fill="var(--color-card)" stroke="none" opacity=".6" />
    </template>
    <template v-else-if="id === 'dragonfruit'">
      <path d="M20 6c8 0 13 7 13 15s-6 14-13 14S7 29 7 21 12 6 20 6z" fill="#d6178f" />
      <g fill="var(--color-green, #3a8f4a)" stroke-width="1.6">
        <path d="M20 6c-2-2-2-4 0-5 2 1 2 3 0 5z" /><path d="M9 15c-3-1-5 0-6 2 3 1 5 0 6-2z" /><path d="M31 15c3-1 5 0 6 2-3 1-5 0-6-2z" />
        <path d="M11 27c-3 1-4 3-4 5 3-1 4-3 4-5z" /><path d="M29 27c3 1 4 3 4 5-3-1-4-3-4-5z" /><path d="M20 22c-2 1-3 3-2 5 2-1 3-3 2-5z" />
      </g>
      <ellipse cx="14" cy="13" rx="2.6" ry="1.8" fill="var(--color-card)" stroke="none" opacity=".6" />
    </template>
    <template v-else-if="id === 'jelly'">
      <ellipse cx="20" cy="32" rx="15" ry="4" fill="var(--color-card)" />
      <path d="M9 31c-1-6 0-12 2-16 2-5 16-5 18 0 2 4 3 10 2 16-3 2-19 2-22 0z" fill="#1fb5c4" />
      <path d="M11 15c4 3 14 3 18 0" fill="none" stroke-width="1.6" />
      <path d="M14 19c-1 3-1 6 0 9" fill="none" stroke="var(--color-card)" stroke-width="2" opacity=".75" />
    </template>
    <template v-else-if="id === 'pudding'">
      <ellipse cx="20" cy="33" rx="15" ry="4" fill="var(--color-card)" />
      <path d="M10 32l3-18h14l3 18c-4 2-16 2-20 0z" fill="#ffd966" />
      <path d="M13 14h14l1 5c-2 2-3-1-5 1s-3-1-5 0-3-1-6 0z" fill="#b8621b" stroke-width="1.6" />
      <path d="M15 22v7" fill="none" stroke="var(--color-card)" stroke-width="2" opacity=".75" />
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
