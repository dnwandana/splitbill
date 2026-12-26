<script lang="ts" setup>
import { computed, ref } from 'vue'
import { Accordion } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { useBill } from '../../composables/useBill'
import { useStep } from '../../composables/useStep'
import { billShareText } from '../../utils/share-text'

const { people, split, receipt, isShared, format, restart } = useBill()
const { leaveToStart } = useStep()

const message = ref('')
const isAsking = ref(false)

// `restart` removes the receipt while this page is still on the screen.
const text = computed(() =>
  billShareText(split.value, { names: people.value, format }, (receipt.value?.tax ?? 0) > 0)
)

async function startAgain() {
  restart()
  await leaveToStart()
}

function splitAnother() {
  if (isShared.value) void startAgain()
  else isAsking.value = true
}

/** A large group gets one closed row for each person, at each width. */
const isLarge = computed(() => split.value.people.length >= 5)
const personCount = computed(() =>
  split.value.people.length === 1 ? '1 person' : `${split.value.people.length} people`
)
</script>

<template>
  <StepShell title="Who pays what" :message="message" wide class="results-shell">
    <ReceiptPaper v-if="isLarge" class="-mx-1.5 mt-3.5 min-w-0">
      <Accordion type="multiple">
        <BillPersonReceipt
          v-for="share in split.people"
          :key="share.index"
          :share="share"
          mode="accordion"
          @message="message = $event"
        />
      </Accordion>
    </ReceiptPaper>

    <div v-else class="-mx-1.5 mt-3.5 flex w-auto flex-col gap-2.5">
      <BillPersonReceipt
        v-for="share in split.people"
        :key="share.index"
        :share="share"
        mode="fixed"
        @message="message = $event"
      />
    </div>

    <ConfirmDialog
      v-model:open="isAsking"
      title="Split another bill?"
      text="You did not share this bill. The names, the items, and the amounts go away."
      confirm-label="Start a new bill"
      @confirm="startAgain"
    />

    <template #bottom>
      <div class="flex flex-col gap-2.5">
        <div class="flex flex-col gap-0.5">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3">
            <p class="text-[13px] text-muted-foreground">Bill total</p>
            <p class="text-[13px] text-muted-foreground">{{ personCount }}</p>
          </div>
          <p class="font-mono text-[26px] leading-tight font-bold tabular-nums wrap-anywhere">{{ format(split.total) }}</p>
        </div>
        <BillShareButton label="Share with everyone" :text="text" target="everyone" @message="message = $event" />
        <BillShareButton
          label="Copy the text"
          :text="text"
          target="everyone"
          variant="ghost"
          copy-only
          @message="message = $event"
        />
        <Button variant="ghost" @click="splitAnother">Split another bill</Button>
      </div>
    </template>
  </StepShell>
</template>

<style>
@media (min-width: 1024px) {
  .results-shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    align-items: start;
    gap: 26px;
    width: 100%;
    max-width: 1180px;
    margin-inline: auto;
    padding-inline: 18px;
  }

  .results-shell > div:first-child {
    min-width: 0;
    max-width: none;
    padding-inline: 0;
  }

  .results-shell > [data-testid='bottom-area'] {
    min-width: 0;
    align-self: start;
    padding-top: 18px;
    padding-bottom: 22px;
    background-color: transparent;
  }

  .results-shell > [data-testid='bottom-area'].sticky {
    position: sticky;
    top: 18px;
    bottom: auto;
  }

  .results-shell > [data-testid='bottom-area'] > div {
    display: block;
    max-width: none;
    padding-inline: 0;
  }

  .results-shell > [data-testid='bottom-area'] > div > div {
    min-width: 0;
  }
}
</style>
