<script lang="ts" setup>
import { Button } from '@/components/ui/button'
import { useBill } from '../../composables/useBill'
import { useStep } from '../../composables/useStep'

const { readPhoto } = useBill()
const { go } = useStep()

function usePhoto(): void {
  readPhoto()
  void go('people')
}
</script>

<template>
  <StepShell title="Can you read each line?" wide>
    <div class="mt-3.5 grid grid-cols-1 gap-x-[18px] gap-y-3.5 lg:grid-cols-2">
      <div class="min-w-0">
        <BillPhotoThumb enlarge />
      </div>
      <div class="min-w-0">
        <p class="mb-3.5 text-muted-foreground">A sharp photo gives correct prices.</p>
        <ReceiptPaper class="-mx-1.5 text-[15px] leading-snug">
          <p class="text-[13px]">
            When you continue, SplitBill sends the photo to OpenRouter, and an AI model reads it. SplitBill does not keep
            the photo.
            <!-- The vertical padding makes the link 44 px high and does not move the lines. -->
            <NuxtLink to="/privacy" class="py-3.5 underline underline-offset-[3px]">Privacy</NuxtLink>
          </p>
        </ReceiptPaper>
      </div>
    </div>

    <template #bottom>
      <Button size="lg" @click="usePhoto">Use this photo</Button>
      <BillPhotoPicker labels="again" />
    </template>
  </StepShell>
</template>
