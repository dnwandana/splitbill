<script lang="ts" setup>
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

defineProps<{
  title: string
  text: string
  confirmLabel: string
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  confirm: []
}>()

// The dialog has no trigger element, so it keeps the control that had the focus.
let opener: HTMLElement | null = null

function keepOpener() {
  opener = document.activeElement as HTMLElement | null
}

function focusOpener(event: Event) {
  event.preventDefault()
  opener?.focus()
}

function confirm() {
  emit('confirm')
  emit('update:open', false)
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="bill-view" :show-close-button="false" @open-auto-focus="keepOpener" @close-auto-focus="focusOpener">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>{{ text }}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" @click="emit('update:open', false)">Cancel</Button>
        <Button @click="confirm">{{ confirmLabel }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
