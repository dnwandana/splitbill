<script lang="ts" setup>
import { onMounted, useId, useTemplateRef } from 'vue'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useTheme } from '../composables/useTheme'
import { useVisitStats } from '../composables/useVisitStats'

const TITLE = 'What happens with your data - SplitBill'
const DESCRIPTION = 'What SplitBill does with your photo, your bill, and the statistics of your visit.'

useSeoMeta({ title: TITLE, description: DESCRIPTION })
useHead({ link: [{ rel: 'canonical', href: 'https://splitbill.wandana.dev/privacy' }] })

const { isConfigured } = useVisitStats()
const router = useRouter()
const { isVisitOnly } = useTheme()
const themeId = useId()
const themeTextId = `${themeId}-state`

// The heading gets the focus after a change of page, not on the first load.
const isFirstLoad = useNuxtApp().isHydrating
const heading = useTemplateRef<HTMLHeadingElement>('heading')
onMounted(() => {
  if (!isFirstLoad) heading.value?.focus({ preventScroll: true })
})

function back() {
  // vue-router writes `back` only for an entry of the app, so the user stays in the app.
  if (window.history.state?.back) router.back()
  else void router.replace('/')
}
</script>

<template>
  <main id="main-content" class="mx-auto min-h-dvh w-full max-w-[440px] px-[18px] pt-[18px] pb-[22px]">
    <div class="mb-3 flex items-center justify-between gap-3">
      <Button variant="ghost" class="-ml-4" @click="back">Back</Button>
      <span class="text-[13.5px] text-muted-foreground">Privacy</span>
    </div>

    <ReceiptPaper class="-mx-1.5 text-[15px] leading-snug">
      <h1 ref="heading" tabindex="-1" class="text-[25px] leading-[1.1] font-bold tracking-[-0.025em]">
        What happens with your data
      </h1>

      <template v-if="isConfigured">
        <hr class="my-3.5 border-t-[1.5px] border-dashed">
        <CountSwitch />
      </template>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <div class="flex min-h-11 flex-wrap items-center justify-between gap-2.5">
        <div>
          <Label :for="themeId" class="min-h-6">Color theme</Label>
          <p :id="themeTextId" class="text-[13px] text-muted-foreground">
            {{ isVisitOnly ? 'For this visit only. Your browser blocks the storage.' : '' }}
          </p>
        </div>
        <ThemeSelect :id="themeId" :described-by="themeTextId" />
      </div>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <h2 class="font-bold">The photo</h2>
      <p class="mt-1 text-[13px]">
        Your browser makes the photo smaller and removes the location data. The photo then goes through the SplitBill
        server to OpenRouter, and to the company that runs the AI model. OpenRouter sends the photo only to companies
        that do not keep it. SplitBill does not store the photo.
      </p>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <h2 class="font-bold">Names, items, and amounts</h2>
      <p class="mt-1 text-[13px]">
        The names never leave your browser, except when you share the result. The items and the amounts come from the
        photo, so the AI model sees them. SplitBill stores none of them. They go away when you close or reload this tab.
      </p>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <h2 class="font-bold">Statistics</h2>
      <div v-if="isConfigured" class="mt-1 text-[13px]">
        <p>
          SplitBill counts a visit with Umami only after you say "Yes", without cookies. "Yes" also sends the data of
          this visit from before your answer. It has the events, the campaign tags, the load times, the layout changes,
          the response time to a tap, and the time on the page. Until then, this data stays in this tab. SplitBill does
          not read Do Not Track or Global Privacy Control, because it asks you. "No" stops all later data. Umami gets:
        </p>
        <ul class="my-1.5 list-disc pl-5">
          <li>the page, its title, and the page that you came from</li>
          <li>the campaign tags of the link, when it has them</li>
          <li>the screen size, the language, the browser, and the device type</li>
          <li>the approximate location and a session id</li>
          <li>the load times, the layout changes, the response time to a tap, and the time on the page</li>
          <li>
            9 events: a photo is selected, manual entry starts, the photo is read, the photo is not read, the people are
            ready, the items are checked, all items are assigned, the result is shared, and a new bill starts
          </li>
          <li>
            short data with some events: camera or file, the seconds as a range, the cause of a failure, if you changed
            a line or the tax, and how you shared
          </li>
        </ul>
        <p>
          The numbers of items and people go out as ranges, for example 3-4. Umami gets no names, items, amounts, or
          file names.
        </p>
      </div>
      <p v-else class="mt-1 text-[13px]">This site has no statistics.</p>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <h2 class="font-bold">Your IP address</h2>
      <p v-if="isConfigured" class="mt-1 text-[13px]">
        After "Yes", Umami uses your IP address for a moment, to make the session id and to find the approximate location.
        The address is not in the statistics. Umami and the host of this site can keep it in their own logs. The
        SplitBill server holds it in memory, to limit the number of photos.
      </p>
      <p v-else class="mt-1 text-[13px]">
        The host of this site can keep it in its own logs. The SplitBill server holds it in memory, to limit the number
        of photos.
      </p>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <h2 class="font-bold">How long</h2>
      <p class="mt-1 text-[13px]">
        <template v-if="isConfigured">Umami keeps the statistics for 6 months. </template>SplitBill keeps no bill.
      </p>

      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <h2 class="font-bold">In your browser</h2>
      <!-- The vertical padding makes each link 44 px high and does not move the lines. -->
      <template v-if="isConfigured">
        <p class="mt-1 text-[13px]">
          SplitBill stores two values in your browser: your answer about the statistics, and your color theme, when you
          select Light or Dark. "System" removes the theme.
          If a file of the page does not load, the browser keeps a time for this tab, to reload the page only one time.
        </p>
        <p class="mt-1.5 text-[13px]">
          SplitBill uses
          <a href="https://openrouter.ai/privacy" target="_blank" rel="noopener" class="py-3.5 underline underline-offset-[3px]">OpenRouter</a>
          to read the photo, and
          <a href="https://umami.is/privacy" target="_blank" rel="noopener" class="py-3.5 underline underline-offset-[3px]">Umami</a>
          for the statistics.
        </p>
      </template>
      <p v-else class="mt-1 text-[13px]">
        SplitBill stores one value in your browser: your color theme, when you select Light or Dark. "System" removes it. If a file of the page does not load, the browser keeps a
        time for this tab, to reload the page only one time. SplitBill uses OpenRouter to read the photo.
      </p>
    </ReceiptPaper>
  </main>
</template>
