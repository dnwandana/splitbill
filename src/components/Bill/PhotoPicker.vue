<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, useId, useTemplateRef } from 'vue'
import { cn } from 'cn'
import { buttonVariants } from '@/components/ui/button'
import { useBill } from '../../composables/useBill'
import type { PhotoProblem } from '../../utils/shrink-photo'

type Source = 'camera' | 'file'

const props = defineProps<{
  labels: 'start' | 'again'
  /** Gives "Take another photo" the filled look. */
  filled?: boolean
}>()

const emit = defineEmits<{ chosen: [] }>()

const PROBLEMS: Record<PhotoProblem, string> = {
  type: 'SplitBill cannot read this type of file. Choose a JPEG, PNG, or WebP photo.',
  size: 'This photo is larger than 25 MB. Choose a smaller photo.'
}

const { photoProblem, hasItems, choosePhoto } = useBill()
const id = useId()
const root = useTemplateRef<HTMLDivElement>('root')

const controls = computed(() =>
  props.labels === 'start'
    ? [
        {
          text: 'Take a photo',
          source: 'camera' as Source,
          capture: 'environment' as const,
          look: buttonVariants({ size: 'lg' })
        },
        {
          text: 'Choose a photo',
          source: 'file' as Source,
          capture: undefined,
          look: buttonVariants({ variant: 'ghost' })
        }
      ]
    : [
        // With no `capture`, the phone offers the camera and the files.
        {
          text: 'Take another photo',
          source: 'file' as Source,
          capture: undefined,
          look: buttonVariants(props.filled ? { size: 'lg' } : { variant: 'outline' })
        }
      ]
)

/** Holds the photo while the question is open. */
const kept = ref<{ file: File; source: Source } | null>(null)

function choose(file: File, source: Source) {
  if (choosePhoto(file, source)) emit('chosen')
}

/** Takes a photo from a selection or a drop. It asks first when a bill exists. */
function offer(file: File, source: Source) {
  if (hasItems.value) kept.value = { file, source }
  else choose(file, source)
}

function take(input: HTMLInputElement, source: Source) {
  const file = input.files?.[0]
  // An empty value lets the user select the same file again.
  input.value = ''
  if (file) offer(file, source)
}

function confirm() {
  if (kept.value) choose(kept.value.file, kept.value.source)
}

function close() {
  kept.value = null
}

// The change listener misses files selected before hydration.
onMounted(() => {
  root.value?.querySelectorAll('input').forEach((input) => {
    take(input, input.dataset.source as Source)
  })
})

onUnmounted(() => {
  photoProblem.value = null
})

defineExpose({
  drop(file: File) {
    offer(file, 'file')
  }
})
</script>

<template>
  <div
    ref="root"
    class="flex flex-col gap-2"
    :class="{ 'photo-picker-start': props.labels === 'start' }"
  >
    <template v-for="control in controls" :key="control.text">
      <input
        :id="`${id}-${control.source}`"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        :capture="control.capture"
        :data-source="control.source"
        class="sr-only"
        @change="take($event.target as HTMLInputElement, control.source)"
      >
      <!-- A label opens the file dialog before the hydration. A button cannot do this. -->
      <label
        :for="`${id}-${control.source}`"
        :data-source="control.source"
        :class="cn(control.look, 'cursor-pointer')"
      >
        {{ control.text }}
      </label>
    </template>

    <!-- The element stays in the page, so that a screen reader reads a new message. -->
    <p role="alert" :class="photoProblem ? 'text-sm text-destructive' : 'sr-only'">
      {{ photoProblem ? PROBLEMS[photoProblem] : '' }}
    </p>

    <ConfirmDialog
      :open="kept !== null"
      title="Start a new bill?"
      text="Your items go away. The names stay."
      confirm-label="Start a new bill"
      @update:open="close"
      @confirm="confirm"
    />
  </div>
</template>

<style scoped>
input:focus-visible + label {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

@media (min-width: 1024px) {
  .photo-picker-start label[data-source='camera'] {
    background-color: transparent;
    color: var(--foreground);
  }

  .photo-picker-start label[data-source='camera']:hover {
    background-color: var(--accent);
    color: var(--accent-foreground);
  }

  .photo-picker-start label[data-source='file'] {
    background-color: var(--primary);
    color: var(--primary-foreground);
  }

  .photo-picker-start label[data-source='file']:hover {
    background-color: color-mix(in srgb, var(--primary) 88%, var(--primary-foreground));
  }
}
</style>
