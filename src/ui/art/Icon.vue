<script setup lang="ts">
// 線條小圖示（24×24，跟著文字顏色）
import type { IconName } from './icons'
defineProps<{ name: IconName }>()
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <path v-if="name === 'back'" d="M10 5 3 12l7 7M3.5 12H21" />
    <path v-else-if="name === 'home'" d="M3 11.5 12 4l9 7.5M5.5 9.5V20h5v-5.5h3V20h5V9.5" />
    <path v-else-if="name === 'arrow'" d="M14 5l7 7-7 7M20.5 12H3" />
    <path v-else-if="name === 'menu'" d="M3 6h18M3 12h18M3 18h12" />
    <path v-else-if="name === 'close'" d="M5 5l14 14M19 5 5 19" />
    <path v-else-if="name === 'check'" d="M4 12.5 9.5 18 20 6" />
    <path v-else-if="name === 'play'" d="M7 4.5v15l12-7.5z" fill="currentColor" />
    <path v-else-if="name === 'again'" d="M19.5 9A8 8 0 1 0 20 14M20 3.5V9h-5.5" />
    <path v-else-if="name === 'exit'" d="M10 4H4v16h6M9 12h12M16 7l5 5-5 5" />
    <path v-else-if="name === 'pass'" d="M4 12h10M10 7l5 5-5 5M19 5v14" />
    <path v-else-if="name === 'book'" d="M12 6C10 4.5 6.5 4 3 4.5v14c3.5-.5 7 0 9 1.5 2-1.5 5.5-2 9-1.5v-14C17.5 4 14 4.5 12 6zM12 6v14" />
    <path v-else-if="name === 'pencil'" d="M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4" />
    <path v-else-if="name === 'bulb'" d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c1 1 1.5 2 1.5 3.5h5c0-1.5.5-2.5 1.5-3.5A6 6 0 0 0 12 3z" />
    <g v-else-if="name === 'badge'"><path d="M3 5.5h18v14H3z" /><circle cx="8.5" cy="11" r="2.2" /><path d="M5.2 16.8c.7-1.7 1.8-2.5 3.3-2.5s2.6.8 3.3 2.5M14.5 10h4M14.5 14h4" /></g>
    <g v-else-if="name === 'online'"><circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none" /><path d="M8.2 14.8a5.4 5.4 0 0 1 7.6 0M5.2 11.6a9.6 9.6 0 0 1 13.6 0M2.4 8.4a13.6 13.6 0 0 1 19.2 0" /></g>
    <g v-else-if="name === 'swap'"><path d="M4 8h15M15 4l4 4-4 4" /><path d="M20 16H5M9 12l-4 4 4 4" /></g>
    <g v-else-if="name === 'person'"><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20.5c.8-4 3.6-6.2 7.5-6.2s6.7 2.2 7.5 6.2" /></g>
    <g v-else-if="name === 'people'"><circle cx="8.3" cy="8.6" r="3" /><path d="M2.5 20c.6-3.4 2.8-5.3 5.8-5.3s5.2 1.9 5.8 5.3" /><circle cx="16.3" cy="7.2" r="2.7" /><path d="M15.2 12.9c.4-.1.7-.1 1.1-.1 2.8 0 4.8 1.8 5.3 5" /></g>
    <!-- 觀賞電腦對戰：機器人的頭（天線、兩隻眼睛） -->
    <g v-else-if="name === 'robot'"><path d="M4.5 8.5h15v11h-15z" /><path d="M12 8.5V4.5" /><circle cx="12" cy="3.6" r="1" fill="currentColor" stroke="none" /><path d="M8.8 12.6v1.6M15.2 12.6v1.6M9 17h6" /><path d="M2.5 12v4M21.5 12v4" /></g>
    <path v-else-if="name === 'pause'" d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor" stroke="none" />
    <g v-else-if="name === 'stepBack'"><path d="M19 5v14L8.5 12z" fill="currentColor" stroke="none" /><path d="M5.5 5v14" stroke-width="2.8" /></g>
    <g v-else-if="name === 'next'"><path d="M5 5v14L15.5 12z" fill="currentColor" stroke="none" /><path d="M18.5 5v14" stroke-width="2.8" /></g>
    <g v-else-if="name === 'eye'"><path d="M2.5 12c2.6-4.4 5.8-6.5 9.5-6.5s6.9 2.1 9.5 6.5c-2.6 4.4-5.8 6.5-9.5 6.5S5.1 16.4 2.5 12z" /><circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none" /></g>
    <g v-else-if="name === 'copy'"><path d="M8 8h12v12H8z" /><path d="M16 8V4H4v12h4" /></g>
    <g v-else-if="name === 'lock'"><path d="M5.5 11h13v9h-13z" /><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></g>
    <path v-else-if="name === 'sound'" d="M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />
    <g v-else-if="name === 'gacha'"><circle cx="12" cy="8.5" r="6" /><path d="M7 13.5V21h10v-7.5M10 18h4" /><circle cx="10.2" cy="7.6" r="1.3" /><circle cx="13.9" cy="9.6" r="1.3" /></g>
    <g v-else-if="name === 'info'"><circle cx="12" cy="12" r="9" /><path d="M12 10.5V17M12 7v.5" /></g>
    <g v-else-if="name === 'gear'"><path d="M18.94 10.08 L21.49 10.55 L21.49 13.45 L18.94 13.92 L18.26 15.55 L19.73 17.69 L17.69 19.73 L15.55 18.26 L13.92 18.94 L13.45 21.49 L10.55 21.49 L10.08 18.94 L8.45 18.26 L6.31 19.73 L4.27 17.69 L5.74 15.55 L5.06 13.92 L2.51 13.45 L2.51 10.55 L5.06 10.08 L5.74 8.45 L4.27 6.31 L6.31 4.27 L8.45 5.74 L10.08 5.06 L10.55 2.51 L13.45 2.51 L13.92 5.06 L15.55 5.74 L17.69 4.27 L19.73 6.31 L18.26 8.45Z" stroke-linejoin="round" /><circle cx="12" cy="12" r="3.2" /></g>
    <path v-else-if="name === 'rock'" d="M4 15c-1-4 1.5-8.5 6-9.5 4-1 9 1 10 5.5 1 4-2 8-7 8.5S5 18.5 4 15z" fill="currentColor" />
    <g v-else-if="name === 'paper'"><path d="M5 3h10l4 4v14H5z" /><path d="M8 11h8M8 15h8" /></g>
    <g v-else-if="name === 'scissors'"><circle cx="7" cy="18" r="3" /><circle cx="17" cy="18" r="3" /><path d="M8.5 15.5 17 3M15.5 15.5 7 3" /></g>
  </svg>
</template>
