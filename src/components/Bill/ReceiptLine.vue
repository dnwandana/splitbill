<script lang="ts" setup>
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useBill } from '../../composables/useBill'
import { parseAmount, parseQuantity } from '../../utils/number-input'

const props = defineProps<{ index: number; open: boolean }>()
const emit = defineEmits<{ open: []; close: []; removed: [] }>()

const { receipt, digits, format, updateLine } = useBill()

const id = useId()
const root = useTemplateRef<HTMLLIElement>('root')

const item = computed(() => receipt.value?.items[props.index])
const name = computed(() => item.value?.name.trim() ?? '')

// Keep invalid input visible while the user edits the numbers.
const quantity = ref('')
const price = ref('')
// The initial values come from the bill and need no validation.
let firstQuantity = ''
let firstPrice = ''
/** An empty price of a new line shows no message before the user tries it. */
const isPriceTried = ref(false)

function priceText(value: number) {
  const fixed = value.toFixed(digits.value)
  // A currency change does not convert amounts, so keep the other decimals.
  return Number(fixed) === value ? fixed : String(value)
}

watch(
  () => props.open,
  (isOpen) => {
    const current = item.value
    if (!isOpen || !current) return
    firstQuantity = String(current.quantity)
    firstPrice =
      current.price === 0 && !current.name.trim()
        ? ''
        : priceText(current.price)
    quantity.value = firstQuantity
    price.value = firstPrice
    isPriceTried.value = false
  },
  { immediate: true }
)

const isQuantityWrong = computed(
  () =>
    quantity.value !== firstQuantity && parseQuantity(quantity.value) === null
)
const isPriceWrong = computed(() => {
  // A line with no name and no price goes away later.
  if (!price.value.trim()) return name.value !== ''
  return (
    price.value !== firstPrice &&
    parseAmount(price.value, digits.value) === null
  )
})
const showPriceError = computed(
  () => isPriceWrong.value && (price.value !== '' || isPriceTried.value)
)
const example = computed(() => (digits.value === 0 ? '12500' : '12.50'))

function setName(text: string | number) {
  const next = String(text)
  updateLine(
    props.index,
    !next.trim() && !price.value.trim()
      ? { name: next, price: 0 }
      : { name: next }
  )
}

function setQuantity(text: string | number) {
  quantity.value = String(text)
  const value = quantity.value === firstQuantity ? Number(firstQuantity) : parseQuantity(quantity.value)
  if (value !== null) updateLine(props.index, { quantity: value })
}

function setPrice(text: string | number) {
  price.value = String(text)
  isPriceTried.value = true
  // A saved price can have more decimals than the newly selected currency.
  if (price.value && price.value === firstPrice) {
    updateLine(props.index, { price: Number(firstPrice) })
    return
  }
  const value =
    !price.value.trim() && !name.value
      ? 0
      : parseAmount(price.value, digits.value)
  if (value !== null) updateLine(props.index, { price: value })
}

watch(digits, (_, oldDigits) => {
  const current = item.value
  if (!props.open || !current || !price.value.trim()) return
  if (
    price.value === firstPrice ||
    parseAmount(price.value, oldDigits) !== null
  ) {
    // The bill has this price, so only its text changes.
    firstPrice = priceText(current.price)
    price.value = firstPrice
  } else {
    // The new currency may allow the draft price.
    setPrice(price.value)
  }
})

const find = (selector: string) =>
  root.value?.querySelector<HTMLElement>(selector)

defineExpose({
  /** Puts the focus on the first wrong field. Returns true when there is one. */
  focusInvalid(): boolean {
    if (!props.open) return false
    isPriceTried.value = true
    const field = isQuantityWrong.value
      ? 'quantity'
      : isPriceWrong.value
        ? 'price'
        : null
    if (field) find(`[data-field="${field}"]`)?.focus()
    return field !== null
  },
  /** Puts the focus on the button of a closed line, or on the name of an open line. */
  focus(): void {
    find(props.open ? '[data-field="name"]' : 'button')?.focus()
  }
})
</script>

<template>
  <li ref="root">
    <form
      v-if="open && item"
      class="-mx-2.5 my-1 rounded-md bg-accent p-2.5"
      novalidate
      @submit.prevent="emit('close')"
    >
      <FieldGroup class="gap-2.5">
        <Field>
          <FieldLabel :for="`${id}-name`">Name</FieldLabel>
          <Input
            :id="`${id}-name`"
            data-field="name"
            :model-value="item.name"
            autocomplete="off"
            dir="auto"
            @update:model-value="setName"
          />
        </Field>

        <div class="flex items-start gap-2">
          <Field class="min-w-0 flex-1">
            <FieldLabel :for="`${id}-quantity`">Quantity</FieldLabel>
            <Input
              :id="`${id}-quantity`"
              data-field="quantity"
              class="font-mono"
              :model-value="quantity"
              inputmode="decimal"
              autocomplete="off"
              :aria-invalid="isQuantityWrong ? 'true' : undefined"
              :aria-describedby="
                isQuantityWrong ? `${id}-quantity-error` : undefined
              "
              @update:model-value="setQuantity"
            />
            <FieldError v-if="isQuantityWrong" :id="`${id}-quantity-error`">
              Type a number above 0, such as 2.
            </FieldError>
          </Field>

          <Field class="min-w-0 flex-1">
            <FieldLabel :for="`${id}-price`">Price for one</FieldLabel>
            <Input
              :id="`${id}-price`"
              data-field="price"
              class="text-right font-mono tabular-nums"
              :model-value="price"
              inputmode="decimal"
              autocomplete="off"
              :aria-invalid="showPriceError ? 'true' : undefined"
              :aria-describedby="
                showPriceError ? `${id}-price-error` : undefined
              "
              @update:model-value="setPrice"
            />
            <FieldError v-if="showPriceError" :id="`${id}-price-error`">
              Type a price such as {{ example }}, with no thousands sign.
            </FieldError>
          </Field>
        </div>
      </FieldGroup>

      <div class="mt-1.5 flex justify-between">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="-ml-2.5 text-destructive"
          :aria-label="name ? `Delete ${name}` : 'Delete this line'"
          @click="emit('removed')"
        >
          Delete
        </Button>
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          class="-mr-2.5 font-bold"
          >Done</Button
        >
      </div>
    </form>

    <Button
      v-else-if="item"
      variant="ghost"
      class="-mx-2.5 flex w-[calc(100%+20px)] items-start justify-between gap-3 px-2.5 text-left text-[15px] leading-snug font-normal"
      @click="emit('open')"
    >
      <span class="min-w-0 wrap-anywhere">
        <bdi>{{ name || 'New line' }}</bdi>
        <span v-if="item.quantity !== 1">{{ ` ×${item.quantity}` }}</span>
      </span>
      <span class="shrink-0 text-right font-mono tabular-nums">{{
        format(item.quantity * item.price)
      }}</span>
    </Button>
  </li>
</template>
