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
  <StepShell title="Can you read each line?" side="fit">
    <template #side>
      <div class="mt-3.5 min-w-0">
        <BillPhotoThumb enlarge />
      </div>
    </template>

    <p class="mt-3.5 text-muted-foreground">A sharp photo gives correct prices.</p>
    <p class="mt-3.5 text-[13px] leading-snug">
      When you continue, SplitBill sends the photo to OpenRouter, and an AI model reads it. SplitBill does not keep
      the photo.
      <!-- The vertical padding makes the link 44 px high and does not move the lines. -->
      <NuxtLink to="/privacy" class="py-3.5 underline underline-offset-[3px]">Privacy</NuxtLink>
    </p>

    <template #bottom>
      <Button size="lg" @click="usePhoto">Use this photo</Button>
      <BillPhotoPicker labels="again" />
    </template>
  </StepShell>
</template>
