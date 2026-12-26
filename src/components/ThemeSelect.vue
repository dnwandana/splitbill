<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useTheme } from '../composables/useTheme'
import { parseTheme } from '../utils/theme'

defineProps<{ id?: string; describedBy?: string }>()

const { choice, setTheme, syncFromDom } = useTheme()
// Only the browser knows the theme, so the server and the first client render show System.
const isMounted = ref(false)

onMounted(() => {
  syncFromDom()
  isMounted.value = true
})
</script>

<template>
  <NativeSelect
    :id="id"
    :model-value="isMounted ? choice : 'system'"
    :disabled="!isMounted"
    :aria-describedby="describedBy"
    aria-label="Color theme"
    class="w-64 max-w-full"
    @update:model-value="setTheme(parseTheme($event))"
  >
    <NativeSelectOption value="system">System theme</NativeSelectOption>
    <NativeSelectOption value="light">Light theme</NativeSelectOption>
    <NativeSelectOption value="dark">Dark theme</NativeSelectOption>
  </NativeSelect>
</template>
