<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useMediaQuery, useObjectUrl } from '@vueuse/core'
import { Accordion } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useBill } from '../../composables/useBill'
import { useStep } from '../../composables/useStep'

const { people, receipt, photo, unassigned, format, completeStep, split } = useBill()
const { go } = useStep()

const items = computed(() => receipt.value?.items ?? [])
const tax = computed(() => receipt.value?.tax ?? 0)
const assigned = computed(() => items.value.length - unassigned.value.length)
const progressText = computed(() => `${assigned.value} of ${items.value.length} items assigned`)
const percent = computed(() => (items.value.length ? (assigned.value / items.value.length) * 100 : 0))

/** The allocated line amount of each person on each item. */
const byItem = computed<Map<number, Map<number, number>>>(() => {
  const result = new Map<number, Map<number, number>>()
  for (const person of split.value.people) {
    for (const line of person.lines) {
      let amounts = result.get(line.itemIndex)
      if (!amounts) {
        amounts = new Map()
        result.set(line.itemIndex, amounts)
      }
      amounts.set(person.index, line.amount)
    }
  }
  return result
})
const emptyAllocated = new Map<number, number>()

// The same unit as `lg:` in Tailwind. With px, a different browser font size gives two breakpoints.
const isDesktop = useMediaQuery('(min-width: 64rem)')
/** On a phone, a large group gives long items, so only one item is open. */
const mode = computed(() => (people.value.length >= 5 && !isDesktop.value ? 'accordion' : 'fixed'))
// useObjectUrl also releases the URL.
const photoUrl = useObjectUrl(photo)

/** The items that show their share editor. */
const editing = ref(new Set<number>())

function setEditing(index: number, value: boolean) {
  if (editing.value.has(index) === value) return
  const next = new Set(editing.value)
  if (value) next.add(index)
  else next.delete(index)
  editing.value = next
}

/** The open item in accordion mode. */
const active = ref<number | null>(unassigned.value[0] ?? null)

function itemIndexFrom(target: Element): number | null {
  const host = target.closest('[id^="assign-item-"]')
  if (!host) return null
  const index = Number(host.id.slice('assign-item-'.length))
  return Number.isInteger(index) ? index : null
}

function controlKey(target: HTMLElement): string {
  if (target.dataset.more !== undefined) return `more:${target.dataset.more}`
  if (target.dataset.less !== undefined) return `less:${target.dataset.less}`
  if (target.dataset.chip !== undefined) return `chip:${target.dataset.chip}`
  if (target.dataset.control) return target.dataset.control
  if (target.matches('button[aria-expanded], h2[tabindex]')) return 'header'
  return ''
}

function onFocusIn(event: FocusEvent) {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  const item = itemIndexFrom(target)
  if (item === null) return
  if (mode.value === 'fixed') active.value = item
}

function controlSelector(key: string): string | null {
  if (key === 'header') return mode.value === 'accordion' ? 'button[aria-expanded]' : 'h2'
  const [kind, value] = key.split(':')
  if (kind === 'more') return `[data-more="${value}"]`
  if (kind === 'less') return `[data-less="${value}"]`
  if (kind === 'chip') return `[data-chip="${value}"]`
  if (key === 'rows') return '[data-control="rows"]'
  if (key === 'everyone') return '[data-control="everyone"]'
  if (key === 'next') return '[data-control="next"]'
  return null
}

// The layout changes before the render, so the chosen item is open in the new layout.
watch(mode, async () => {
  const element = document.activeElement
  const item = element && itemIndexFrom(element)
  active.value = item ?? active.value ?? unassigned.value[0] ?? null
  if (item === null || !(element instanceof HTMLElement)) return
  const selector = controlSelector(controlKey(element))
  await nextTick()
  const root = document.getElementById(`assign-item-${item}`)
  if (!root) return
  const target =
    (selector ? root.querySelector<HTMLElement>(selector) : null) ??
    root.querySelector<HTMLElement>(
      mode.value === 'accordion' ? 'button[aria-expanded]' : 'h2'
    )
  target?.focus({ preventScroll: true })
})

const listProps = computed(() =>
  mode.value === 'accordion'
    ? {
        as: 'ul',
        type: 'single',
        collapsible: true,
        modelValue: active.value === null ? '' : String(active.value),
        'onUpdate:modelValue': (value: unknown) => {
          active.value = typeof value === 'string' && value !== '' ? Number(value) : null
        }
      }
    : {}
)

/** Opens the item, and moves the focus to its header. */
async function openItem(index: number) {
  active.value = index
  await nextTick()
  // The item that closes leaves the page one frame later, and the list then moves.
  await new Promise(requestAnimationFrame)
  const element = document.getElementById(`assign-item-${index}`)
  element?.scrollIntoView({ block: 'start' })
  element
    ?.querySelector<HTMLElement>(mode.value === 'accordion' ? 'button[aria-expanded]' : 'h2')
    ?.focus({ preventScroll: true })
}

/** Opens the next item without a person. After the last one, it starts at the top. */
function next(index: number) {
  const item = unassigned.value.find((i) => i > index) ?? unassigned.value.find((i) => i !== index)
  if (item !== undefined) void openItem(item)
}

/** Goes to Results, or to the first item that has no person. */
function confirm() {
  const [first] = unassigned.value
  if (first === undefined) {
    completeStep('assign')
    void go('results')
    return
  }
  void openItem(first)
}
</script>

<template>
  <StepShell title="Who had what?" :message="progressText" side="fixed">
    <template v-if="isDesktop && photo" #side>
      <img
        :src="photoUrl"
        alt="Your photo of the receipt"
        class="mt-3.5 block h-auto w-full rounded-md"
      >
    </template>

    <div
      class="mt-3.5"
      :class="{ 'grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6': isDesktop }"
    >
      <ReceiptPaper class="min-w-0 text-[15px] leading-snug" :class="{ '-mx-1.5': !isDesktop }">
        <Progress :model-value="percent" aria-label="Assigned items" />
        <p class="mt-1.5 text-[13px] text-muted-foreground">{{ progressText }}</p>
        <hr class="mt-3 mb-1 border-t-[1.5px] border-dashed">

        <div @focusin="onFocusIn">
          <component :is="mode === 'accordion' ? Accordion : 'ul'" v-bind="listProps">
            <BillAssignItem
              v-for="(_, index) in items"
              :key="index"
              :item-index="index"
              :mode="mode"
              :allocated="byItem.get(index) ?? emptyAllocated"
              :editing="editing.has(index)"
              @update:editing="setEditing(index, $event)"
              @next="next(index)"
            />
          </component>
        </div>

        <template v-if="tax > 0">
          <hr class="my-3 border-t-[1.5px] border-dashed">
          <p class="flex justify-between gap-3 text-[13px] text-muted-foreground">
            <span>Tax and service goes by share</span>
            <span class="font-mono text-end tabular-nums">{{ format(tax) }}</span>
          </p>
        </template>
      </ReceiptPaper>

      <div
        v-if="isDesktop"
        class="sticky top-[18px] max-h-[calc(100dvh-7rem-var(--consent-h,0px))] min-w-0 overflow-y-auto"
      >
        <ReceiptPaper>
          <PersonAmounts layout="column" />
        </ReceiptPaper>
      </div>
    </div>

    <template #bottom>
      <PersonAmounts v-if="!isDesktop" layout="row" />
      <Button size="lg" class="lg:ml-auto lg:w-[300px]" @click="confirm">
        {{ unassigned.length ? `${unassigned.length} left to assign` : 'See who pays what' }}
      </Button>
    </template>
  </StepShell>
</template>
