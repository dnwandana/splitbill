<script lang="ts" setup>
import { computed } from 'vue'
import { useBill } from '../../composables/useBill'

defineProps<{ layout: 'row' | 'column' }>()

const { people, receipt, split, format } = useBill()

const rows = computed(() =>
  people.value.map((name, index) => ({ name, total: split.value.people[index]?.total ?? 0 }))
)
/** From 5 people, the cells do not fit a phone, so the row scrolls. */
const isMany = computed(() => people.value.length >= 5)
const hasTax = computed(() => (receipt.value?.tax ?? 0) > 0)

const segmenter = new Intl.Segmenter()
/** A character can have more than one code point, for example an emoji. */
const initial = (name: string) => [...segmenter.segment(name)][0]?.segment ?? ''
</script>

<template>
  <div
    v-if="layout === 'row'"
    data-testid="amounts"
    role="group"
    aria-label="Amount of each person"
    class="flex gap-1.5"
    :class="{ '-mx-[18px] overflow-x-auto px-[18px] py-0.5 focus-visible:-outline-offset-2': isMany }"
    :tabindex="isMany ? 0 : undefined"
  >
    <div
      v-for="(row, index) in rows"
      :key="index"
      :data-person="(index % 8) + 1"
      class="person-tint min-w-0 rounded-lg px-2 py-1.5 text-[13px] leading-[1.3]"
      :class="isMany ? 'max-w-[150px] min-w-[78px] shrink-0' : 'flex-1'"
    >
      <span class="block truncate" dir="auto">{{ row.name }}</span>
      <!-- A long amount wraps instead of overflowing the cell. -->
      <span class="block text-end font-mono font-bold tabular-nums break-words">
        {{ format(row.total) }}
      </span>
    </div>
  </div>

  <div v-else data-testid="amounts" role="group" aria-label="Amount of each person">
    <ul>
      <li v-for="(row, index) in rows" :key="index" class="flex items-center gap-2.5 py-1">
        <span
          aria-hidden="true"
          :data-person="(index % 8) + 1"
          class="person-tint flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold"
        >{{ initial(row.name) }}</span>
        <span class="min-w-0 flex-1 truncate" dir="auto">{{ row.name }}</span>
        <span class="min-w-0 text-end font-mono text-[17px] font-bold tabular-nums break-words">
          {{ format(row.total) }}
        </span>
      </li>
    </ul>
    <p class="mt-2 flex items-start justify-between gap-3 text-[13px] text-muted-foreground">
      <span class="min-w-0">{{ hasTax ? 'Total with tax and service' : 'Total' }}</span>
      <span class="min-w-0 text-end font-mono tabular-nums break-words">{{ format(split.total) }}</span>
    </p>
  </div>
</template>
