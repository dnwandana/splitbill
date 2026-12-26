<script lang="ts" setup>
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import { cn } from 'cn'
import { AccordionHeader, AccordionTrigger } from 'reka-ui'
import { AccordionContent, AccordionItem } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useBill } from '../../composables/useBill'
import { isUnequal } from '../../utils/assignments'

const props = defineProps<{
  itemIndex: number
  mode: 'fixed' | 'accordion'
  allocated: ReadonlyMap<number, number>
  editing: boolean
}>()
const emit = defineEmits<{
  next: []
  'update:editing': [value: boolean]
}>()

const { people, receipt, assignments, unassigned, format, toggle, everyone, clear, equalize } = useBill()

const isAccordion = computed(() => props.mode === 'accordion')
const hasNext = computed(() => unassigned.value.some((index) => index !== props.itemIndex))

const item = computed(() => receipt.value?.items[props.itemIndex])
const name = computed(() => item.value?.name ?? '')
const amount = computed(() => (item.value ? item.value.quantity * item.value.price : 0))
const selected = computed(() => Object.keys(assignments.value[props.itemIndex] ?? {}).map(Number))
const isEveryone = computed(() => selected.value.length === people.value.length)

const isSharedItem = computed(() => selected.value.length >= 2)
const showRows = computed(() => isSharedItem.value && props.editing)

// Shares that are not equal open the rows. The rows then stay open when the shares get equal.
watch(
  () => isUnequal(assignments.value, props.itemIndex),
  (unequal) => {
    if (unequal) emit('update:editing', true)
  },
  { immediate: true }
)
watch(isSharedItem, (shared) => {
  if (!shared) emit('update:editing', false)
})

/** The people that have a name button. With rows, these are the people without the item. */
const choices = computed(() =>
  people.value
    .map((person, index) => ({ person, index }))
    .filter(({ index }) => !showRows.value || !selected.value.includes(index))
)

const segmenter = new Intl.Segmenter()
/** Closed items show initials in dots. */
const dots = computed(() =>
  selected.value.slice(0, isEveryone.value ? 3 : 5).map((person) => ({
    person,
    initial: [...segmenter.segment(people.value[person] ?? '')][0]?.segment ?? ''
  }))
)

/** Closed items show names, a count, or "Everyone". */
const who = computed(() => {
  if (isEveryone.value) return 'Everyone'
  const count = selected.value.length
  return count > 2 ? `${count} people` : selected.value.map((person) => people.value[person]).join(', ')
})

/** The share of each person on an equal item, or its summary when cents differ. */
const share = computed(() => {
  if (!isSharedItem.value) return ''
  if (isUnequal(assignments.value, props.itemIndex)) return 'Not equal'
  const values = selected.value.map((person) => props.allocated.get(person))
  const first = values[0]
  if (first !== undefined && values.every((value) => value === first)) {
    return `${format(first)} each`
  }
  return `${selected.value.length} people · Split equally`
})

/** The collapsed header already shows the count in `who`, so it is not repeated. */
const collapsedShare = computed(() =>
  share.value === `${who.value} · Split equally` ? 'Split equally' : share.value
)

const card = useTemplateRef<HTMLElement>('card')
const rows = useTemplateRef('rows')
const notEqual = useTemplateRef('notEqual')

const status = computed(() => {
  if (showRows.value) return 'Change the shares.'
  const count = selected.value.length
  if (count === 0) return 'Nobody yet'
  if (count === 1) return 'Not shared'
  return share.value
})

/** Toggles the one person that is different in the new value of the group. */
function change(value: unknown) {
  const next = value as number[]
  const person = people.value.findIndex((_, i) => next.includes(i) !== selected.value.includes(i))
  if (person < 0) return
  toggle(props.itemIndex, person)
  if (showRows.value) void nextTick(() => rows.value?.focusRow(person))
}

/** Opens the rows, or goes back to equal shares. */
async function switchRows() {
  if (!showRows.value) {
    emit('update:editing', true)
    await nextTick()
    rows.value?.focusRow()
    return
  }
  equalize(props.itemIndex)
  emit('update:editing', false)
  await nextTick()
  notEqual.value?.$el.focus()
}

async function removed(person: number) {
  if (isSharedItem.value) return
  equalize(props.itemIndex)
  emit('update:editing', false)
  await nextTick()
  card.value?.querySelector<HTMLElement>(`[data-chip="${person}"]`)?.focus()
}
</script>

<template>
  <component
    :is="isAccordion ? AccordionItem : 'li'"
    :id="`assign-item-${itemIndex}`"
    v-bind="isAccordion ? { as: 'li', value: String(itemIndex) } : {}"
    class="mt-2.5 rounded-xl border-[1.5px] border-input not-last:border-b-[1.5px]"
    :class="isAccordion ? 'data-[state=open]:border-foreground' : 'px-3 pt-2.5 pb-3'"
  >
    <AccordionHeader v-if="isAccordion" as="h2">
      <AccordionTrigger class="group/item block min-h-11 w-full rounded-xl px-3 py-2.5 text-left">
        <span class="flex items-baseline justify-between gap-3">
          <span class="min-w-0 flex-1 font-bold break-words">
            <span dir="auto">{{ name }}</span>
            <template v-if="item && item.quantity !== 1"> ×{{ item.quantity }}</template>
          </span>
          <span class="shrink-0 text-end font-mono whitespace-nowrap">{{ format(amount) }}</span>
        </span>
        <span class="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] group-data-[state=open]/item:hidden">
          <span v-if="selected.length" class="flex min-w-0 flex-1 items-start gap-2">
            <span class="flex shrink-0" aria-hidden="true">
              <span
                v-for="dot in dots"
                :key="dot.person"
                :data-person="(dot.person % 8) + 1"
                class="person-tint -ml-1.5 flex size-[26px] items-center justify-center rounded-full border-[1.5px] border-card text-[11px] font-bold first:ml-0"
              >{{ dot.initial }}</span>
            </span>
            <span class="min-w-0 break-words" dir="auto">{{ who }}</span>
          </span>
          <span v-else class="min-w-0 font-bold break-words text-primary">Nobody yet. Tap to assign</span>
          <span class="text-end break-words text-muted-foreground">{{ collapsedShare }}</span>
        </span>
      </AccordionTrigger>
    </AccordionHeader>
    <div v-else class="flex items-baseline justify-between gap-3">
      <h2 tabindex="-1" class="min-w-0 flex-1 font-bold break-words">
        <span dir="auto">{{ name }}</span>
        <template v-if="item && item.quantity !== 1"> ×{{ item.quantity }}</template>
      </h2>
      <span class="shrink-0 text-end font-mono whitespace-nowrap">{{ format(amount) }}</span>
    </div>

    <!-- The class goes to the box inside the content, not to the region. -->
    <component :is="isAccordion ? AccordionContent : 'div'" :class="isAccordion ? 'px-3 pb-3 text-[15px] leading-snug' : undefined">
      <div ref="card">
      <div class="flex items-center justify-between gap-3 text-[13px]">
        <span class="min-w-0 break-words text-muted-foreground">{{ status }}</span>
        <Button
          variant="ghost"
          data-control="everyone"
          class="-mr-3 shrink-0 px-3 text-[13px] underline underline-offset-4"
          :aria-label="`${isEveryone ? 'Clear' : 'Everyone for'} ${name}`"
          @click="isEveryone ? clear(itemIndex) : everyone(itemIndex)"
        >
          {{ isEveryone ? 'Clear' : 'Everyone' }}
        </Button>
      </div>

      <BillWeightRows v-if="showRows" ref="rows" :item-index="itemIndex" @removed="removed" />

      <ToggleGroup
        v-if="choices.length"
        type="multiple"
        variant="outline"
        :spacing="2"
        :aria-label="name"
        :model-value="selected"
        @update:model-value="change"
      >
        <ToggleGroupItem
          v-for="{ person, index } in choices"
          :key="index"
          :data-chip="index"
          :value="index"
          :data-person="(index % 8) + 1"
          :class="cn('person-tint max-w-[150px] min-w-11 data-[state=off]:bg-transparent data-[state=on]:border-current')"
        >
          <IconCheck v-if="selected.includes(index)" aria-hidden="true" class="shrink-0" />
          <span class="truncate" dir="auto">{{ person }}</span>
        </ToggleGroupItem>
      </ToggleGroup>

      <Button
        v-if="isSharedItem"
        ref="notEqual"
        variant="ghost"
        data-control="rows"
        class="mt-1 -ml-3 px-3 text-[13px] underline underline-offset-4"
        :aria-label="showRows ? `Split ${name} equally` : `Not equal for ${name}`"
        @click="switchRows"
      >
        {{ showRows ? 'Split equally' : 'Not equal' }}
      </Button>

        <Button v-if="isAccordion && hasNext" data-control="next" variant="outline" class="mt-2 w-full" @click="$emit('next')">
          Next item
        </Button>
      </div>
    </component>
  </component>
</template>
