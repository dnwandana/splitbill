<script lang="ts" setup>
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

// The page shows no text of the error object. Such text can contain technical data.
const content = computed(() =>
  props.error.statusCode === 404
    ? { title: 'This page does not exist', text: 'Check the address, or go to the start page.' }
    : {
        title: 'SplitBill had an error',
        text: 'Go to the start page and try again. SplitBill does not store the bill, so you must start again.'
      }
)

useHead({ title: () => content.value.title })
</script>

<template>
  <main id="main-content" class="mx-auto min-h-dvh w-full max-w-md px-[18px] pt-[18px] pb-[22px]">
    <!-- The height is that of the top row of the start page, so the paper does not move. -->
    <div class="mb-3 flex min-h-11 items-center">
      <span class="font-bold">SplitBill</span>
    </div>

    <ReceiptPaper class="-mx-1.5 text-[15px] leading-snug">
      <h1 class="text-[25px] leading-[1.1] font-bold tracking-[-0.025em]">{{ content.title }}</h1>
      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <p>{{ content.text }}</p>
    </ReceiptPaper>

    <!-- A full load is correct here, because the error ended the app. -->
    <Button as="a" href="/" size="lg" class="mt-4 w-full">Go to the start page</Button>
  </main>
</template>
