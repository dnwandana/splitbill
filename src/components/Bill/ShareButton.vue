<script lang="ts" setup>
import {
  computed,
  nextTick,
  onUnmounted,
  ref,
  useId,
  useTemplateRef
} from 'vue'
import { Button } from '@/components/ui/button'
import { useBill } from '../../composables/useBill'
import { copyText, shareText } from '../../utils/share'

const props = defineProps<{
  label: string
  text: string
  target: 'everyone' | 'person'
  copyOnly?: boolean
  variant?: 'default' | 'ghost' | 'link'
}>()

const emit = defineEmits<{ message: [text: string] }>()

const { markShared, billVersion } = useBill()

const fieldId = useId()
const field = useTemplateRef<HTMLTextAreaElement>('field')

const isCopied = ref(false)
const isFailed = ref(false)

const isMain = computed(() => (props.variant ?? 'default') === 'default')

let timer: ReturnType<typeof setTimeout> | undefined
let isGone = false

function reset() {
  clearTimeout(timer)
  if (isCopied.value) emit('message', '')
  isCopied.value = false
  isFailed.value = false
}

async function selectText() {
  isFailed.value = true
  await nextTick()
  field.value?.focus()
  field.value?.select()
  // The selection moves the field to its end. The first line must show.
  if (field.value) field.value.scrollTop = 0
  // The focus makes a fixed bottom area part of the page, so the field can move out of view.
  await nextTick()
  field.value?.scrollIntoView({ block: 'nearest' })
}

async function send() {
  reset()
  const version = billVersion.value
  // Call the browser API before any `await` to preserve user activation.
  const outcome = await (props.copyOnly
    ? copyText(props.text, navigator)
    : shareText(props.text, navigator, () => billVersion.value === version))
  if (billVersion.value !== version) return
  if (outcome === 'cancelled') return
  if (outcome === 'failed') {
    if (!isGone) await selectText()
    return
  }
  markShared(outcome, props.target)
  if (outcome === 'sheet' || isGone) return

  // A second tap can end before this one, so stop its timer.
  clearTimeout(timer)
  isCopied.value = true
  emit('message', 'Copied')
  timer = setTimeout(reset, 2000)
}

onUnmounted(() => {
  isGone = true
  clearTimeout(timer)
})
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <Button
      :variant="variant"
      :size="isMain ? 'lg' : 'default'"
      :class="{
        'max-w-full self-start px-0 text-left text-[13px] [overflow-wrap:anywhere]':
          variant === 'link'
      }"
      @click="send"
    >
      {{ isCopied ? 'Copied' : label }}
    </Button>

    <template v-if="isFailed">
      <label :for="fieldId" class="text-sm font-medium">Copy this text</label>
      <textarea
        :id="fieldId"
        ref="field"
        :value="text"
        rows="6"
        readonly
        dir="auto"
        class="w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
    </template>
  </div>
</template>
