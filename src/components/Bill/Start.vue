<script lang="ts" setup>
import { onMounted, ref, useTemplateRef } from 'vue'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useBill } from '../../composables/useBill'
import { useStep } from '../../composables/useStep'
import { CURRENCY_OPTIONS } from '../../utils/currency'
import { resolveStep } from '../../utils/steps'

const { currency, facts, hasItems, parse, startManual } = useBill()
const { go } = useStep()
const { umamiWebsiteId } = useRuntimeConfig().public

// The heading gets the focus after a change of page, not on the first load.
const isFirstLoad = useNuxtApp().isHydrating
const heading = useTemplateRef<HTMLHeadingElement>('heading')
onMounted(() => {
  if (!isFirstLoad) heading.value?.focus()
})

const picker = useTemplateRef<{ drop(file: File): void }>('picker')
const isAsking = ref(false)

function startByHand() {
  startManual()
  void go('people')
}

function enterByHand() {
  if (hasItems.value) isAsking.value = true
  else startByHand()
}

function dropPhoto(event: DragEvent) {
  const file = event.dataTransfer?.files[0]
  if (file) picker.value?.drop(file)
}

function continueBill() {
  const { hasPhoto, isRead, allAssigned, receiptIsValid } = facts.value
  if (hasPhoto && !isRead && parse.value.status === 'idle') void go('photo')
  else if (allAssigned && receiptIsValid) void go('results')
  else void go(resolveStep('review', facts.value))
}
</script>

<template>
  <main
    id="main-content"
    class="bill-view mx-auto flex min-h-dvh w-full max-w-[1180px] flex-col overflow-x-clip px-[18px] pt-[18px] pb-[22px]"
    @dragover.prevent
    @drop.prevent="dropPhoto"
  >
    <div class="mb-3 flex items-center justify-between gap-3">
      <span class="flex items-center gap-2 font-bold">
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 24 26"
          fill="none"
          class="h-6 w-auto shrink-0 text-primary"
        >
          <path fill="currentColor" d="M2 1H22V25L17 22L12 25L7 22L2 25Z" />
          <path d="M7 7H17M7 12H14M7 17H11" stroke="white" stroke-width="2" />
        </svg>
        SplitBill
      </span>
      <NativeSelect v-model="currency" aria-label="Currency">
        <NativeSelectOption
          v-for="option in CURRENCY_OPTIONS"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}
        </NativeSelectOption>
      </NativeSelect>
    </div>

    <div
      class="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-2 lg:items-center lg:gap-9"
    >
      <div class="flex flex-col">
        <h1
          ref="heading"
          tabindex="-1"
          class="mb-2 text-[2.5rem] lg:text-[4.25rem]"
        >
          Split the bill <em class="italic text-primary">by item.</em>
        </h1>
        <p class="mb-4 max-w-md text-base">
          Pick who had each dish. Tax and service are split by share.
        </p>

        <div data-testid="bottom-area" class="flex flex-col gap-2">
          <Button
            v-if="facts.hasPhoto || facts.isManual"
            variant="outline"
            @click="continueBill"
          >
            Continue your bill
          </Button>
          <BillPhotoPicker ref="picker" labels="start" @chosen="go('photo')" />
          <Button variant="ghost" @click="enterByHand"
            >Enter the items by hand</Button
          >
        </div>
      </div>

      <div class="landing-scene">
        <img src="/nasi-goreng.svg" alt="" class="landing-dish">

        <div class="landing-paper-wrap">
          <ReceiptPaper class="text-[15px] leading-snug">
            <p
              class="mb-1 font-mono text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase"
            >
              Example · USD
            </p>
            <p class="mb-3 text-[1.35rem] leading-tight font-bold">
              Dinner for two
            </p>
            <hr class="my-3.5 border-t-[1.5px] border-dashed">
            <p class="flex justify-between gap-2.5">
              <span>Nasi goreng ×2</span>
              <span class="font-mono text-[0.93em] tabular-nums">$90.00</span>
            </p>
            <p class="text-[13px] text-muted-foreground">
              Ana and Ben, $45.00 each
            </p>
            <p class="mt-2.5 flex justify-between gap-2.5">
              <span>Chicken satay</span>
              <span class="font-mono text-[0.93em] tabular-nums">$38.00</span>
            </p>
            <p class="text-[13px] text-muted-foreground">Ben</p>
            <hr class="my-3.5 border-t-[1.5px] border-dashed">
            <p class="flex justify-between gap-2.5">
              <span>Ana pays</span>
              <span class="font-mono text-[0.93em] tabular-nums">$45.00</span>
            </p>
            <p class="mt-1.5 flex justify-between gap-2.5 font-bold">
              <span>Ben pays</span>
              <span class="font-mono text-[0.93em] tabular-nums">$83.00</span>
            </p>
          </ReceiptPaper>

          <p
            class="mt-5 px-1 font-mono text-[12.5px] leading-normal font-medium text-foreground"
          >
            <template v-if="umamiWebsiteId">
              This visit is counted, without cookies. Your names, items, and
              amounts are not.
            </template>
            <!-- The vertical padding makes the link 44 px high and does not move the lines. -->
            <NuxtLink
              to="/privacy"
              class="py-3.5 text-foreground underline underline-offset-[3px]"
            >
              {{ umamiWebsiteId ? 'Privacy and off switch' : 'Privacy' }}
            </NuxtLink>
          </p>
        </div>
      </div>
    </div>

    <ConfirmDialog
      v-model:open="isAsking"
      title="Start a new bill?"
      text="Your items go away. The names stay."
      confirm-label="Start a new bill"
      @confirm="startByHand"
    />
  </main>
</template>

<style scoped>
.landing-scene {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 32px 18px 8px;
}

.landing-scene::before {
  content: '';
  position: absolute;
  inset: -18%;
  z-index: -1;
  background-image:
    repeating-linear-gradient(
      90deg,
      color-mix(in srgb, var(--foreground) 7%, transparent) 0 1.5rem,
      transparent 1.5rem 3rem
    ),
    repeating-linear-gradient(
      0deg,
      color-mix(in srgb, var(--foreground) 7%, transparent) 0 1.5rem,
      transparent 1.5rem 3rem
    );
  transform: rotate(8deg);
}

.landing-dish {
  position: absolute;
  top: 0;
  right: -4%;
  width: min(58%, 230px);
  height: auto;
  transform: rotate(12deg);
  filter: drop-shadow(0 8px 10px rgb(53 27 16 / 0.18));
}

.landing-paper-wrap {
  position: relative;
  z-index: 1;
  width: min(100%, 330px);
  transform: rotate(-3deg);
  filter: drop-shadow(4px 10px 14px rgb(43 37 25 / 0.14));
}

@media (prefers-color-scheme: dark) {
  .landing-dish {
    filter: drop-shadow(0 8px 10px rgb(0 0 0 / 0.35));
  }

  .landing-paper-wrap {
    filter: drop-shadow(4px 10px 14px rgb(0 0 0 / 0.35));
  }
}
</style>
