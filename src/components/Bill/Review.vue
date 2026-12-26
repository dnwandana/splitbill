<script lang="ts" setup>
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useObjectUrl } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Separator } from '@/components/ui/separator'
import { useBill } from '../../composables/useBill'
import { useStep } from '../../composables/useStep'
import { CURRENCY_OPTIONS } from '../../utils/currency'
import { receiptSubtotal } from '../../utils/receipt-check'

const { receipt, photo, currency, addLine, removeLine, finishReview, completeStep } = useBill()
const { go } = useStep()

const items = computed(() => receipt.value?.items ?? [])
const addArea = useTemplateRef<HTMLDivElement>('addArea')

const totals = useTemplateRef<{ focusInvalid(): boolean }>('totals')
const currencyId = useId()
// useObjectUrl also releases the URL.
const photoUrl = useObjectUrl(photo)

/** Each line component uses its item index. */
const lines: ({ focusInvalid(): boolean; focus(): void } | null)[] = []
const setLine = (index: number, line: unknown) => {
  lines[index] = line as (typeof lines)[number]
}

// Manual entry starts with one empty line, so this line is open.
const [first] = items.value
const openLine = ref<number | null>(
  items.value.length === 1 && first && !first.name && first.price === 0 ? 0 : null
)
const message = ref('')

const NO_ITEM = 'Add one item with a price above 0.'
const isTried = ref(false)
/** The reason stays on the page until an item has a price. */
const isEmptyShown = computed(() => isTried.value && receipt.value !== null && receiptSubtotal(receipt.value) === 0)

/** Returns true when the open line has a wrong field. The field then has the focus. */
const isBlocked = () => openLine.value !== null && (lines[openLine.value]?.focusInvalid() ?? false)

/** Opens or closes a line, and puts the focus on it. */
async function show(open: number | null, focused: number) {
  openLine.value = open
  message.value = ''
  await nextTick()
  if (focused >= 0) lines[focused]?.focus()
  else addArea.value?.querySelector('button')?.focus()
}

function open(index: number) {
  if (!isBlocked()) void show(index, index)
}

function close(index: number) {
  if (!isBlocked()) void show(null, index)
}

function remove(index: number) {
  removeLine(index)
  // The next line has this index now. With no line, the index is -1.
  void show(null, Math.min(index, items.value.length - 1))
}

function add() {
  if (isBlocked()) return
  addLine()
  const last = items.value.length - 1
  void show(last, last)
}

/** Goes to Assign, or says what is missing. */
async function confirm() {
  if (isBlocked() || totals.value?.focusInvalid()) return
  if (!finishReview()) {
    isTried.value = true
    if (items.value.length) lines[0]?.focus()
    else addArea.value?.querySelector('button')?.focus()
    // A screen reader reads only a change, so clear the text before a second tap.
    message.value = ''
    await nextTick()
    message.value = NO_ITEM
    return
  }
  // The clean receipt can have fewer lines, so no line stays open.
  openLine.value = null
  completeStep('review')
  void go('assign')
}
</script>

<template>
  <StepShell title="Is this correct?" :message="message" :narrow="!photo" side="equal">
    <template v-if="photo" #side>
      <div class="mt-3.5 hidden lg:sticky lg:top-[18px] lg:block">
        <img
          :src="photoUrl"
          alt="Your photo of the receipt"
          class="block h-auto max-h-[calc(100dvh-7rem)] w-auto max-w-full rounded-md object-contain"
        >
      </div>
    </template>

    <!-- The frame applies the narrow limit only from 1,024 px, so tablets get it here. -->
    <div class="mt-3.5 min-w-0" :class="{ 'mx-auto w-full max-w-[40rem]': !photo }">
      <!-- The trigger stays above the masked paper while the lines scroll. -->
      <div
        v-if="photo"
        class="sticky top-0 z-10 -mx-[18px] flex items-center justify-between gap-3 bg-background px-[18px] py-2 lg:hidden"
      >
        <p class="text-[13px] text-muted-foreground">Tap the photo to compare.</p>
        <BillPhotoThumb />
      </div>

      <ReceiptPaper class="-mx-1.5 text-[15px] leading-snug lg:mx-0">
        <p class="text-[13px] text-muted-foreground">Tap a line to change it.</p>
        <hr class="my-3 border-t-[1.5px] border-dashed">

        <ul>
          <!-- The key is the index. A line makes new drafts each time it opens. -->
          <BillReceiptLine
            v-for="(_, index) in items"
            :key="index"
            :ref="line => setLine(index, line)"
            :index="index"
            :open="openLine === index"
            @open="open(index)"
            @close="close(index)"
            @removed="remove(index)"
          />
        </ul>

        <div ref="addArea">
          <Button variant="ghost" class="-ml-4 text-sm underline underline-offset-4" @click="add">Add a line</Button>
          <!-- The frame announces this message, so omit the role here. -->
          <p v-if="isEmptyShown" class="text-sm text-destructive">{{ NO_ITEM }}</p>
        </div>

        <Separator class="my-3 border-t-[1.5px] border-dashed bg-transparent data-[orientation=horizontal]:h-0" />
        <BillReceiptTotals ref="totals" @message="message = $event" />
      </ReceiptPaper>

      <Field orientation="horizontal" class="mt-3.5 flex-wrap">
        <FieldLabel :for="currencyId" class="flex-none!">Currency</FieldLabel>
        <NativeSelect :id="currencyId" v-model="currency" class="w-64 max-w-full">
          <NativeSelectOption v-for="option in CURRENCY_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </NativeSelectOption>
        </NativeSelect>
      </Field>
    </div>

    <template #bottom>
      <Button size="lg" @click="confirm">The items are correct</Button>
    </template>
  </StepShell>
</template>
