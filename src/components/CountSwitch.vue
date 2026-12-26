<script lang="ts" setup>
import { computed, onMounted, ref, useId } from 'vue'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useVisitStats } from '../composables/useVisitStats'
import type { CountingState } from '../utils/analytics'

const { analytics } = useVisitStats()

const id = useId()
const textId = `${id}-state`

// Only the browser knows the setting, so the server and the first client render have no state.
const state = ref<CountingState | null>(null)
// The storage does not hold this result, so it must stay when the user opens the page again.
const isVisitOnly = useState('count-visit-only', () => false)

onMounted(() => {
  state.value = analytics?.state() ?? null
})

const text = computed(() => {
  switch (state.value) {
    case 'on':
      return 'On. Without cookies.'
    case 'off':
      return isVisitOnly.value
        ? 'Off for this visit only. Your browser blocks the storage of this setting.'
        : 'Off. This browser sends no statistics.'
    case 'browser':
      return 'Off, from your browser setting'
    default:
      return ''
  }
})

function change(on: boolean) {
  if (!analytics) return
  isVisitOnly.value = analytics.setCounting(on) === 'visit-only' && !on
  state.value = analytics.state()
}
</script>

<template>
  <div class="flex min-h-11 items-center justify-between gap-2.5">
    <div>
      <Label :for="id" class="min-h-6 text-[15px] font-bold">Count my visits</Label>
      <p :id="textId" class="text-[13px] text-muted-foreground">{{ text }}</p>
    </div>
    <Switch
      :id="id"
      :model-value="state === 'on'"
      :disabled="state === null || state === 'browser'"
      :aria-describedby="textId"
      @update:model-value="change"
    />
  </div>
</template>
