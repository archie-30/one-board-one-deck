<script setup lang="ts">
// 放射狀選單：從頭像中心依序彈出（錯開 25ms、ease-out-back），收起反向更快（150ms）。
// 手指劃到的那一格放大 1.25 倍、被手指輕輕吸過去一點；中間顯示那一格的名字。
// 只用 transform、opacity 做動畫。位置、哪一格被選由外面（TossTarget）算好傳進來。
import { computed, nextTick, onMounted, ref } from 'vue'
import TossIcon from './TossIcon.vue'

const props = defineProps<{
  /** 選單中心（畫面座標） */
  cx: number
  cy: number
  angles: number[]
  radius: number
  entries: { id: string; label: string; empty?: boolean }[]
  /** 手指指到第幾格（-1＝沒有） */
  hover: number
  /** 手指位置（劃的時候讓那一格被吸過去一點） */
  finger: { x: number; y: number } | null
  /** 收起中 */
  closing: boolean
  /** 減少動態：直接出現 */
  still: boolean
}>()
const emit = defineEmits<{ pick: [i: number]; dismiss: [] }>()

const shown = ref(false)
onMounted(async () => {
  await nextTick()
  // 先畫在中心（縮小、透明），下一格畫面再放出去，transition 才會跑
  requestAnimationFrame(() => requestAnimationFrame(() => (shown.value = true)))
})

const pos = computed(() =>
  props.angles.map((a) => {
    const r = (a * Math.PI) / 180
    return { x: Math.cos(r) * props.radius, y: Math.sin(r) * props.radius }
  }),
)
function slotStyle(i: number) {
  const p = pos.value[i]
  let px = 0
  let py = 0
  if (i === props.hover && props.finger) {
    // 被手指吸過去一點（最多 10px）
    const dx = props.finger.x - (props.cx + p.x)
    const dy = props.finger.y - (props.cy + p.y)
    const d = Math.hypot(dx, dy) || 1
    const k = Math.min(10, d * 0.25) / d
    px = dx * k
    py = dy * k
  }
  const n = props.entries.length
  return {
    '--x': `${p.x + px}px`,
    '--y': `${p.y + py}px`,
    '--d': props.closing ? `${(n - 1 - i) * 10}ms` : `${i * 25}ms`,
  }
}
const label = computed(() => (props.hover >= 0 ? props.entries[props.hover]?.label : ''))
</script>

<template>
  <Teleport to="body">
    <div class="rm" :class="{ shown: shown && !closing, closing, still }" :style="{ '--cx': `${cx}px`, '--cy': `${cy}px` }" @contextmenu.prevent>
      <div class="dim" @pointerdown.prevent="emit('dismiss')" />
      <button
        v-for="(e, i) in entries"
        :key="e.id + i"
        type="button"
        class="slot"
        :class="{ on: i === hover, empty: e.empty }"
        :style="slotStyle(i)"
        :aria-label="e.label"
        tabindex="-1"
        @click="!e.empty && emit('pick', i)"
      >
        <span class="disc"><TossIcon v-if="!e.empty" :id="e.id" /></span>
      </button>
      <p class="name t-black" :class="{ on: !!label }">{{ label }}</p>
    </div>
  </Teleport>
</template>

<style scoped>
.rm {
  position: fixed;
  inset: 0;
  z-index: 940;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.dim {
  position: absolute;
  inset: 0;
  background: rgb(20 20 20 / 0.22);
  opacity: 0;
  transition: opacity 0.2s ease-out;
}
.shown .dim {
  opacity: 1;
}
.closing .dim {
  opacity: 0;
  transition-duration: 0.15s;
}
.slot {
  position: absolute;
  left: var(--cx);
  top: var(--cy);
  width: 3rem;
  height: 3rem;
  margin: -1.5rem 0 0 -1.5rem;
  padding: 0;
  border: 0;
  background: none;
  transform: translate3d(0, 0, 0) scale(0.25);
  opacity: 0;
  transition:
    transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1) var(--d),
    opacity 0.16s ease-out var(--d);
  will-change: transform, opacity;
  cursor: pointer;
}
.shown .slot {
  transform: translate3d(var(--x), var(--y), 0) scale(1);
  opacity: 1;
}
.shown .slot.on {
  transform: translate3d(var(--x), var(--y), 0) scale(1.25);
  transition:
    transform 0.14s cubic-bezier(0.34, 1.56, 0.64, 1),
    opacity 0.16s ease-out;
}
.closing .slot {
  transform: translate3d(0, 0, 0) scale(0.25);
  opacity: 0;
  transition:
    transform 0.15s cubic-bezier(0.5, 0, 0.75, 0) var(--d),
    opacity 0.12s ease-in var(--d);
}
.disc {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0.42rem;
  border: 2px solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-card);
  box-shadow: 3px 3px 0 var(--color-ink);
}
.on .disc {
  background: var(--color-yellow);
}
.empty .disc {
  border-style: dashed;
  box-shadow: none;
  opacity: 0.55;
}
.name {
  position: absolute;
  left: var(--cx);
  top: var(--cy);
  margin: 0;
  padding: 0.2rem 0.6rem;
  border-radius: 99px;
  background: var(--color-ink);
  color: var(--color-card);
  font-size: 0.85rem;
  white-space: nowrap;
  pointer-events: none;
  transform: translate(-50%, -50%) scale(0.8);
  opacity: 0;
  transition:
    transform 0.14s ease-out,
    opacity 0.12s ease-out;
}
.name.on {
  transform: translate(-50%, -50%) scale(1);
  opacity: 1;
}
.still .slot,
.still .dim,
.still .name {
  transition: none !important;
}
</style>
