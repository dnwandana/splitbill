<script lang="ts" setup>
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useBill } from '../../composables/useBill'
import { parseAmount } from '../../utils/number-input'
import { roundedTotal } from '../../utils/receipt-check'

const emit = defineEmits<{ message: [text: string] }>()

const SAME = 'Same as the total on the receipt.'

const {
  receipt,
  printedTotal,
  totals,
  digits,
  format,
  setTax,
  addDifferenceToTax,
  dropIncludedTax
} = useBill()

const id = useId()
const root = useTemplateRef<HTMLDivElement>('root')
const result = useTemplateRef<HTMLDivElement>('result')

const tax = computed(() => receipt.value?.tax ?? 0)
const example = computed(() => (digits.value === 0 ? '12500' : '12.50'))

// Keep invalid input visible while the user edits the tax.
const text = ref('')
const isWrong = ref(false)
/** The tax that the text stands for. A different tax comes from outside the field. */
let textTax = 0

function showTax() {
  textTax = tax.value
  const fixed = textTax.toFixed(digits.value)
  // A currency change does not convert amounts, so keep the other decimals.
  text.value = Number(fixed) === textTax ? fixed : String(textTax)
  isWrong.value = false
}

showTax()
watch(tax, (value) => {
  if (value !== textTax) showTax()
})
watch(digits, () => {
  // The new currency may allow the draft tax amount.
  if (isWrong.value) type(text.value)
  else showTax()
})

function type(value: string | number) {
  text.value = String(value)
  const amount = text.value.trim() ? parseAmount(text.value, digits.value) : 0
  isWrong.value = amount === null
  // A screen reader reads the message again only after a change.
  emit('message', '')
  if (amount === null) return
  textTax = amount
  setTax(amount)
}

const mismatch = computed(() => {
  const check = totals.value
  if (check.kind === 'none' || check.kind === 'equal' || !receipt.value)
    return null
  const says = `The receipt says ${format(printedTotal.value ?? 0)}.`
  if (check.kind === 'tax-included') {
    return {
      text: `${says} That is the sum of the items without the tax.`,
      action: {
        label: 'The tax is already in the prices',
        run: dropIncludedTax
      }
    }
  }
  const difference = format(check.difference)
  if (check.kind === 'higher') {
    return {
      text: `${says} That is ${difference} more.`,
      action: {
        label: `Add ${difference} to tax and service`,
        run: addDifferenceToTax
      }
    }
  }
  return {
    text: `${says} That is ${difference} less. Check the lines.`,
    action: null
  }
})

/** Runs the action of a button. The button goes away, so the focus moves to the result. */
async function fix(run: () => void) {
  run()
  await nextTick()
  result.value?.focus()
  // With more decimals than the currency has, a difference can stay.
  if (totals.value.kind === 'equal') emit('message', SAME)
}

defineExpose({
  /** Puts the focus on the tax when its text is wrong. Returns true in that case. */
  focusInvalid(): boolean {
    if (isWrong.value) root.value?.querySelector('input')?.focus()
    return isWrong.value
  }
})
</script>

<template>
  <div v-if="receipt" ref="root">
    <Field
      orientation="horizontal"
      class="flex-wrap items-start justify-between gap-2"
    >
      <FieldLabel :for="id" class="pt-2.5">Tax and service</FieldLabel>
      <Input
        :id="id"
        class="-mr-[calc(0.5rem+1px)] w-32 pr-2 text-right font-mono tabular-nums"
        :model-value="text"
        inputmode="decimal"
        autocomplete="off"
        :aria-invalid="isWrong ? 'true' : undefined"
        :aria-describedby="isWrong ? `${id}-error` : undefined"
        @update:model-value="type"
      />
      <FieldError v-if="isWrong" :id="`${id}-error`" class="w-full">
        Type an amount such as {{ example }}, with no thousands sign.
      </FieldError>
    </Field>

    <p
      role="group"
      aria-label="Computed total"
      class="mt-2 flex justify-between gap-3 font-bold"
    >
      <span>Total</span>
      <span class="min-w-0 text-right font-mono tabular-nums wrap-anywhere">
        {{ format(roundedTotal(receipt, digits)) }}
      </span>
    </p>

    <div
      ref="result"
      tabindex="-1"
      class="mt-2 rounded-md text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p v-if="totals.kind === 'equal'" class="text-success">{{ SAME }}</p>
      <!-- With the role "alert", a screen reader speaks at each typed digit. Thus this is a group. -->
      <Alert
        v-else-if="mismatch"
        role="group"
        aria-label="The total on the receipt"
        class="gap-2"
      >
        <AlertDescription class="text-sm text-foreground">{{
          mismatch.text
        }}</AlertDescription>
        <Button
          v-if="mismatch.action"
          variant="outline"
          size="sm"
          class="h-auto whitespace-normal"
          @click="fix(mismatch.action.run)"
        >
          {{ mismatch.action.label }}
        </Button>
      </Alert>
    </div>
  </div>
</template>
