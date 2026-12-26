<script lang="ts" setup>
import { useObjectUrl } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useBill } from '../../composables/useBill'

defineProps<{
  /** Shows the photo in the page with a control that opens a larger view. */
  enlarge?: boolean
}>()

const { photo } = useBill()
// useObjectUrl also releases the URL.
const url = useObjectUrl(photo)
</script>

<template>
  <Dialog v-if="photo">
    <template v-if="enlarge">
      <img
        :src="url"
        alt="The photo of your receipt"
        class="block h-auto max-h-[44dvh] w-full rounded-md object-contain lg:max-h-[max(12rem,calc(100dvh-15rem))] lg:w-auto lg:max-w-full"
      >
      <DialogTrigger as-child>
        <Button variant="link" class="-ml-3 lg:-ml-4">Enlarge photo</Button>
      </DialogTrigger>
    </template>
    <DialogTrigger v-else as-child>
      <Button
        variant="outline"
        class="h-14 w-[46px] shrink-0 overflow-hidden rounded p-0"
        aria-label="Show the photo of the receipt"
      >
        <img :src="url" alt="" class="size-full object-cover">
      </Button>
    </DialogTrigger>
    <!-- The dialog has a title and an image, so it needs no description. -->
    <DialogContent
      :aria-describedby="undefined"
      class="bill-view max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[1180px] grid-rows-[auto_minmax(0,1fr)] overflow-hidden sm:max-w-[1180px]"
    >
      <DialogTitle>The receipt</DialogTitle>
      <div
        role="region"
        aria-label="Enlarged receipt"
        tabindex="0"
        class="min-h-0 overflow-auto rounded-sm"
      >
        <img
          :src="url"
          alt="Your photo of the receipt"
          class="block h-auto max-w-none"
          style="min-width: max(125%, 56rem)"
        >
      </div>
    </DialogContent>
  </Dialog>
</template>
