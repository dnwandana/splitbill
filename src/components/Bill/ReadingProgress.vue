<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Progress } from '@/components/ui/progress'

const props = defineProps<{ startedAt: number }>()

const now = ref(Date.now())
const seconds = computed(() => Math.max(0, Math.floor((now.value - props.startedAt) / 1000)))
// The end of the parse is not known, so the bar stays at 95%.
const value = computed(() => Math.min(95, (seconds.value / 30) * 100))

let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div>
    <Progress :model-value="value" aria-label="Reading the receipt" />
    <p class="mt-1.5 text-sm text-muted-foreground">
      Reading the receipt, <span class="font-mono">{{ seconds }}</span> s. It takes up to 30 s.
    </p>
  </div>
</template>
