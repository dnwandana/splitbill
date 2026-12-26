<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { useBill } from '../composables/useBill'
import { useStep } from '../composables/useStep'
import { displayProgress } from '../utils/steps'

defineProps<{
  title: string
  backLabel?: string
  /** Screen readers announce changes to this message. */
  message?: string
  /** Kept for existing callers. Every frame now has the 1,180 px cap. */
  wide?: boolean
}>()

const { step, back } = useStep()
const { isManual } = useBill()
const progress = computed(() => displayProgress(step.value, isManual.value))

// Each step page has its own frame, so a change of step is always a mount.
const isFirstLoad = useNuxtApp().isHydrating
const heading = useTemplateRef<HTMLHeadingElement>('heading')
const area = useTemplateRef<HTMLDivElement>('area')

const isTyping = ref(false)
const isLow = ref(false)
/** The phone keyboard or a low window leaves no room for a fixed area. */
const isSticky = computed(() => !isTyping.value && !isLow.value)

const NOT_TEXT = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']

function isTextField(element: EventTarget | null) {
  if (element instanceof HTMLTextAreaElement) return true
  return element instanceof HTMLInputElement && !NOT_TEXT.includes(element.type)
}

let timer: ReturnType<typeof setTimeout> | undefined
let isPointerDown = false
let isReleaseDue = false

// The area must not move under the finger before the click, or the tap is lost.
function release() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (isPointerDown) isReleaseDue = true
    else isTyping.value = false
  }, 300)
}

function onFocusIn(event: FocusEvent) {
  if (!isTextField(event.target)) return
  clearTimeout(timer)
  isReleaseDue = false
  isTyping.value = true
}

function onFocusOut(event: FocusEvent) {
  if (isTextField(event.target)) release()
}

function onPointerDown() {
  isPointerDown = true
}

function onPointerEnd() {
  isPointerDown = false
  if (!isReleaseDue) return
  isReleaseDue = false
  release()
}

let low: MediaQueryList | undefined
let observer: ResizeObserver | undefined

function onLowChange() {
  isLow.value = low?.matches ?? false
}

/** Keeps the control with the focus above the area. */
function pad() {
  const height = isSticky.value ? (area.value?.getBoundingClientRect().height ?? 0) : 0
  document.documentElement.style.scrollPaddingBottom = `${height}px`
}

const listeners = [
  ['focusin', onFocusIn],
  ['focusout', onFocusOut],
  ['pointerdown', onPointerDown],
  ['pointerup', onPointerEnd],
  ['pointercancel', onPointerEnd]
] as const

onMounted(() => {
  if (!isFirstLoad) {
    window.scrollTo(0, 0)
    heading.value?.focus({ preventScroll: true })
  }

  for (const [type, listener] of listeners) {
    document.addEventListener(type, listener as EventListener, true)
  }
  // A field can have the focus before the frame listens.
  isTyping.value = isTextField(document.activeElement)

  low = window.matchMedia('(max-height: 480px)')
  low.addEventListener('change', onLowChange)
  onLowChange()

  observer = new ResizeObserver(pad)
  watch(
    area,
    (element) => {
      observer?.disconnect()
      if (element) observer?.observe(element, { box: 'border-box' })
      pad()
    },
    { immediate: true, flush: 'post' }
  )
  watch(isSticky, pad, { flush: 'post' })
})

onUnmounted(() => {
  for (const [type, listener] of listeners) {
    document.removeEventListener(type, listener as EventListener, true)
  }
  low?.removeEventListener('change', onLowChange)
  observer?.disconnect()
  clearTimeout(timer)
  document.documentElement.style.scrollPaddingBottom = ''
})
</script>

<template>
  <main id="main-content" class="bill-view flex min-h-dvh w-full flex-col">
    <div class="mx-auto flex w-full max-w-[1180px] flex-1 flex-col px-[18px] pt-[18px] pb-[22px]">
      <div class="mb-3 flex items-center justify-between gap-3">
        <Button variant="ghost" class="-ml-4" @click="back">{{ backLabel ?? 'Back' }}</Button>
        <span v-if="progress" class="text-[13.5px] text-muted-foreground">
          Step {{ progress.current }} of {{ progress.total }}
        </span>
      </div>

      <h1 ref="heading" tabindex="-1" class="mb-1.5 text-[2rem] lg:text-[3rem]">
        {{ title }}
      </h1>

      <slot />
    </div>

    <p role="status" aria-live="polite" class="sr-only">{{ message }}</p>

    <div
      v-if="$slots.bottom"
      ref="area"
      data-testid="bottom-area"
      class="flex flex-col bg-background pt-2.5 pb-[calc(env(safe-area-inset-bottom)+18px)]"
      :class="{ 'sticky bottom-0': isSticky }"
    >
      <div
        class="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-1.5 px-[18px] lg:grid-cols-2 lg:gap-x-[18px]"
      >
        <div class="flex flex-col gap-1.5 lg:col-start-2">
          <slot name="bottom" />
        </div>
      </div>
    </div>
  </main>
</template>
