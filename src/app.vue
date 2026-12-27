<script lang="ts" setup>
import { onMounted, provide } from 'vue'
import { BillKey, createBillState } from './composables/useBill'
import { useVisitStats } from './composables/useVisitStats'
import { CURRENCY_OPTIONS, detectUserCurrency } from './utils/currency'
import { requestParse } from './utils/parse-request'
import { shrinkPhoto } from './utils/shrink-photo'

// The state is here, so a second route keeps the bill.
const { analytics } = useVisitStats()
const bill = createBillState({
  request: requestParse,
  shrink: shrinkPhoto,
  track: (event) => analytics?.track(event)
})
provide(BillKey, bill)

/** Stops a file that misses the drop area. The browser would open it, and the bill would go away. */
function ignoreFile(event: DragEvent) {
  if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  event.dataTransfer.dropEffect = 'none'
}

// The server renders en-US and USD. Only the browser knows the locale of the user.
onMounted(() => {
  window.addEventListener('dragover', ignoreFile)
  window.addEventListener('drop', ignoreFile)
  const { locale, currency } = detectUserCurrency()
  bill.locale.value = locale
  bill.currency.value = CURRENCY_OPTIONS.some((option) => option.value === currency) ? currency : 'USD'
})
</script>

<template>
  <NuxtPage />
  <ConsentBar />
</template>
