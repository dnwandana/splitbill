<script lang="ts" setup>
import { useMediaQuery } from '@vueuse/core'
import { computed, onMounted, onUnmounted, ref, useSlots, useTemplateRef, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { useBill } from '../composables/useBill'
import { useStep } from '../composables/useStep'
import { useTyping } from '../composables/useTyping'
import { displayProgress } from '../utils/steps'

const props = withDefaults(defineProps<{
  title: string
  backLabel?: string
  /** Screen readers announce changes to this message. */
  message?: string
  /** Limits the content column to 40rem, in the center, on desktop. */
  narrow?: boolean
  /** Sets the width of the side column on desktop. */
  side?: 'fit' | 'equal' | 'fixed'
  /** Sets the place of the bottom area on desktop. */
  bottom?: 'below' | 'aside'
}>(), { backLabel: undefined, message: undefined, side: 'equal', bottom: 'below' })

const { step, back } = useStep()
const { isManual } = useBill()
const progress = computed(() => displayProgress(step.value, isManual.value))

// Each step page has its own frame, so a change of step is always a mount.
const isFirstLoad = useNuxtApp().isHydrating
const heading = useTemplateRef<HTMLHeadingElement>('heading')
const area = useTemplateRef<HTMLDivElement>('area')

const isTyping = useTyping()
const isLow = ref(false)
/** The phone keyboard or a low window leaves no room for a fixed area. */
const isSticky = computed(() => !isTyping.value && !isLow.value)
// The same unit as `lg:` in Tailwind. With px, a different browser font size gives two breakpoints.
const isDesktop = useMediaQuery('(min-width: 64rem)')

const SIDE_COLUMNS = {
  fit: 'lg:grid-cols-[minmax(0,auto)_minmax(0,28rem)] lg:justify-center',
  equal: 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
  fixed: 'lg:grid-cols-[250px_minmax(0,1fr)]'
}

const slots = useSlots()
// The slots are not reactive, so this is not a computed. Each render reads them again.
const columns = () => (slots.side ? SIDE_COLUMNS[props.side] : 'lg:grid-cols-[minmax(0,1fr)]')

const content = computed(() => [
  props.bottom === 'aside' ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-x-6' : 'lg:block',
  props.narrow && 'lg:mx-auto lg:w-full lg:max-w-[40rem]'
])

const place = computed(() => [
  isSticky.value && 'sticky bottom-[var(--consent-h,0px)]',
  isSticky.value && props.bottom === 'aside' && 'lg:top-[18px] lg:bottom-auto',
  props.bottom === 'aside' && 'lg:bg-transparent'
])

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

/** Keeps the control with the focus above the area and the consent bar. An area at the side covers no control. */
function pad() {
  const { style } = document.documentElement
  const isAside = props.bottom === 'aside' && isDesktop.value
  const height = area.value?.getBoundingClientRect().height ?? 0
  if (!isSticky.value) style.scrollPaddingBottom = '0px'
  else if (isAside) style.scrollPaddingBottom = 'var(--consent-h, 0px)'
  else style.scrollPaddingBottom = `calc(${height}px + var(--consent-h, 0px))`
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
  watch(isDesktop, pad, { flush: 'post' })
})

onUnmounted(() => {
  for (const [type, listener] of listeners) {
    document.removeEventListener(type, listener as EventListener, true)
  }
  low?.removeEventListener('change', onLowChange)
  observer?.disconnect()
  clearTimeout(timer)
  isTyping.value = false
  document.documentElement.style.scrollPaddingBottom = ''
})
</script>

<template>
  <main id="main-content" class="bill-view flex min-h-dvh w-full flex-col px-[18px] pt-[18px]">
    <!-- 1,144 px is the 1,180 px frame minus the two gutters of main. -->
    <div class="mx-auto w-full max-w-[1144px]">
      <div class="mb-3 flex items-center justify-between gap-3">
        <Button variant="ghost" class="-ml-4" @click="back">{{ backLabel ?? 'Back' }}</Button>
        <span v-if="progress" class="text-[13.5px] text-muted-foreground">
          Step {{ progress.current }} of {{ progress.total }}
        </span>
      </div>

      <h1
        ref="heading"
        tabindex="-1"
        class="mb-1.5 text-[2rem] lg:mx-auto lg:w-fit lg:text-center lg:text-[3rem]"
      >
        {{ title }}
      </h1>
    </div>

    <!-- The grid of the frame. Below 1,024 px it makes no box. -->
    <div
      class="contents lg:mx-auto lg:grid lg:w-full lg:max-w-[1144px] lg:items-start lg:gap-x-6"
      :class="columns()"
    >
      <!-- The side is as high as the row, so a page can make its photo sticky. -->
      <div v-if="$slots.side" class="min-w-0 lg:self-stretch">
        <slot name="side" />
      </div>

      <!-- The content wrapper. The bottom area sticks inside this box on desktop. -->
      <div class="contents lg:min-w-0" :class="content">
        <div class="flex min-w-0 flex-1 flex-col pb-[22px] lg:flex-none">
          <slot />
          <!-- The notice on Photo has this link already. -->
          <NuxtLink
            v-if="step !== 'photo'"
            to="/privacy"
            class="mt-2 inline-flex min-h-11 items-center self-start text-[13px] text-muted-foreground underline underline-offset-[3px]"
          >
            Privacy
          </NuxtLink>
        </div>

        <div
          v-if="$slots.bottom"
          ref="area"
          data-testid="bottom-area"
          class="-mx-[18px] flex flex-col gap-1.5 bg-background px-[18px] pt-2.5 pb-[calc(max(0px,env(safe-area-inset-bottom)-var(--consent-h,0px))+18px)] lg:mx-0 lg:px-0"
          :class="place"
        >
          <slot name="bottom" />
        </div>
      </div>
    </div>

    <p role="status" aria-live="polite" class="sr-only">{{ message }}</p>
  </main>
</template>
