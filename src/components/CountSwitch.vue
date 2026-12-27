<script lang="ts" setup>
import { computed, onMounted, useId } from 'vue'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useVisitStats } from '../composables/useVisitStats'

const { state, isVisitOnly, answer, sync } = useVisitStats()

const id = useId()
const textId = `${id}-state`

onMounted(() => sync('mount'))

const text = computed(() => {
  switch (state.value) {
    case 'yes':
      return 'On. Without cookies.'
    case 'ask':
    case 'no':
      return isVisitOnly.value
        ? 'Off for this visit only. Your browser blocks the storage of this setting.'
        : 'Off. This browser sends no statistics.'
    case 'blocked':
      return 'Off. Your browser blocks the storage of your answer.'
    default:
      return ''
  }
})

function change(on: boolean) {
  answer(on ? 'yes' : 'no')
}
</script>

<template>
  <div class="flex min-h-11 items-center justify-between gap-2.5">
    <div>
      <Label :for="state === 'blocked' ? undefined : id" class="min-h-6 text-[15px] font-bold">
        Count my visits
      </Label>
      <p :id="textId" class="text-[13px] text-muted-foreground">{{ text }}</p>
    </div>
    <Switch
      v-if="state !== 'blocked'"
      :id="id"
      :model-value="state === 'yes'"
      :disabled="state === null"
      :aria-describedby="textId"
      @update:model-value="change"
    />
  </div>
</template>
