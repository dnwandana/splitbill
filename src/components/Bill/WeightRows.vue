<script lang="ts" setup>
import { computed, nextTick, useTemplateRef } from 'vue'
import { Button } from '@/components/ui/button'
import { useBill } from '../../composables/useBill'
import { MAX_WEIGHT } from '../../utils/assignments'

const props = defineProps<{ itemIndex: number }>()
const emit = defineEmits<{ removed: [person: number] }>()

const { people, assignments, split, format, weigh } = useBill()
const root = useTemplateRef<HTMLElement>('root')

const rows = computed(() => {
  const weights = assignments.value[props.itemIndex] ?? {}
  return people.value.flatMap((name, person) => {
    const weight = weights[person]
    if (weight === undefined) return []
    const line = split.value.people[person]?.lines.find((l) => l.itemIndex === props.itemIndex)
    return [{ person, name, weight, amount: line?.amount ?? 0 }]
  })
})

/** Puts the focus on the − of the person, or of the first row. */
function focusRow(person?: number) {
  const selector = person === undefined ? '[data-less]' : `[data-less="${person}"]`
  root.value?.querySelector<HTMLElement>(selector)?.focus()
}

defineExpose({ focusRow })

async function less(person: number, weight: number) {
  if (weight > 1) {
    weigh(props.itemIndex, person, -1)
    return
  }
  const position = rows.value.findIndex((row) => row.person === person)
  weigh(props.itemIndex, person, -1)
  // With fewer than 2 rows, the parent closes the rows. The emit must be first,
  // because an unmounted component cannot emit.
  if (rows.value.length >= 2) {
    await nextTick()
    focusRow((rows.value[position] ?? rows.value.at(-1))?.person)
  }
  emit('removed', person)
}
</script>

<template>
  <div ref="root">
    <div
      v-for="row in rows"
      :key="row.person"
      role="group"
      :aria-label="`${row.name}, ${row.weight} ${row.weight === 1 ? 'share' : 'shares'}`"
      class="flex items-center justify-between gap-2 py-1"
    >
      <div class="flex min-w-0 flex-col items-start gap-0.5">
        <span
          :data-person="(row.person % 8) + 1"
          class="person-tint max-w-full truncate rounded-full px-2.5 text-sm font-bold"
          dir="auto"
        >{{ row.name }}</span>
        <span class="font-mono text-[13px] whitespace-nowrap">{{ format(row.amount) }}</span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          :data-less="row.person"
          :aria-label="`One share less for ${row.name}`"
          @click="less(row.person, row.weight)"
        >
          −
        </Button>
        <span class="w-7 text-center font-mono font-bold">{{ row.weight }}</span>
        <Button
          variant="outline"
          size="icon"
          class="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          :data-more="row.person"
          :aria-disabled="row.weight >= MAX_WEIGHT"
          :aria-label="`One share more for ${row.name}`"
          @click="weigh(itemIndex, row.person, 1)"
        >
          +
        </Button>
      </div>
    </div>
  </div>
</template>
