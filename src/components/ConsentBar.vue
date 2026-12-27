<script lang="ts" setup>
import { useMediaQuery } from '@vueuse/core'
import { computed, onMounted, onUnmounted, useId, useTemplateRef, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { useStep } from '../composables/useStep'
import { useTyping } from '../composables/useTyping'
import { useVisitStats } from '../composables/useVisitStats'
import type { ConsentAnswer } from '../utils/analytics'

const { isConfigured, state, answer, sync } = useVisitStats()
const route = useRoute()
const id = useId()
const bar = useTemplateRef<HTMLElement>('bar')

// The state is null on the server and until the mount, so a visitor who answered sees no flash.
const isShown = computed(() => isConfigured && state.value === 'ask')

const { step } = useStep()
const isTyping = useTyping()
// The bar grows with the font size of the browser, so the limits use rem: 480 px and 640 px by default.
const isLow = useMediaQuery('(max-height: 30rem)')
const isLowForStep = useMediaQuery('(max-height: 40rem)')

/** A step also has a bottom area, so it needs a higher window. */
const isOnStep = computed(() => route.path === '/' && step.value !== 'start')
/** The phone keyboard or a low window leaves no room for a fixed bar. */
const isSticky = computed(() => !isTyping.value && !(isOnStep.value ? isLowForStep.value : isLow.value))

let observer: ResizeObserver | undefined

/** Tells the page how much space the bar takes at the window bottom. */
function publish() {
  const { style } = document.documentElement
  if (!bar.value) return void style.removeProperty('--consent-h')
  style.setProperty('--consent-h', `${isSticky.value ? bar.value.getBoundingClientRect().height : 0}px`)
}

onMounted(() => {
  observer = new ResizeObserver(publish)
  watch(
    bar,
    (element) => {
      observer?.disconnect()
      if (element) observer?.observe(element, { box: 'border-box' })
      publish()
    },
    { immediate: true, flush: 'post' }
  )
  watch(isSticky, publish, { flush: 'post' })
  sync('mount')
})

onUnmounted(() => {
  observer?.disconnect()
  document.documentElement.style.removeProperty('--consent-h')
})

function give(value: ConsentAnswer) {
  // Read the focus first. The bar closes after the answer, and the focus then goes to the body.
  const hadFocus = bar.value?.contains(document.activeElement) ?? false
  answer(value)
  if (hadFocus) document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
}
</script>

<template>
  <!-- bill-view also changes the canvas of the page, so only the bill pages get it. -->
  <!-- The rule of bill-view is in no CSS layer, so the card color needs the important mark. -->
  <!-- Forced colors make the transparent border visible. -->
  <section
    v-if="isShown"
    ref="bar"
    :aria-labelledby="id"
    class="z-20 w-full border-t border-transparent bg-card! px-[18px] pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] text-card-foreground print:hidden"
    :class="{ 'bill-view': route.path === '/', 'sticky bottom-0': isSticky }"
  >
    <div
      class="mx-auto flex w-full max-w-[1144px] flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6"
    >
      <p class="text-[13px] leading-normal">
        <strong :id="id">Can SplitBill count your visit and clicks?</strong>
        No cookies, no ads. Your names, items, and amounts are not counted.
        <!-- The vertical padding makes the link 44 px high and does not move the lines. -->
        <NuxtLink
          v-if="route.path !== '/privacy'"
          to="/privacy"
          class="py-3.5 underline underline-offset-[3px]"
        >Privacy</NuxtLink>
      </p>
      <div class="flex gap-2.5">
        <Button variant="outline" class="flex-1 lg:w-28 lg:flex-none" @click="give('no')">No</Button>
        <Button variant="outline" class="flex-1 lg:w-28 lg:flex-none" @click="give('yes')">Yes</Button>
      </div>
    </div>
  </section>
</template>
