<script lang="ts" setup>
import { computed } from 'vue'
import { useObjectUrl } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { useBill } from '../../composables/useBill'
import { PARSE_FAILURE_MESSAGES, type ParseFailureReason } from '../../utils/parse-error'

const props = defineProps<{ reason: ParseFailureReason }>()
const emit = defineEmits<{ retry: [], manual: [] }>()

const { photo, people } = useBill()

const address = useObjectUrl(photo)

const isNotReadable = computed(() => props.reason === 'not-readable')
// A new try does not help when the service rejects the calls, so manual entry comes first.
const isManualFirst = computed(() => props.reason === 'limit' || props.reason === 'busy')
</script>

<template>
  <div>
    <!-- The buttons are outside the alert, so a screen reader reads only the failure. -->
    <div role="alert">
      <h2 class="text-lg leading-tight font-bold">
        {{ isNotReadable ? 'The photo was not readable' : 'The app did not read the receipt' }}
      </h2>
      <p class="mt-2.5">{{ PARSE_FAILURE_MESSAGES[reason] }}</p>
    </div>

    <p v-if="people.length" class="mt-1">
      Your {{ people.length }} {{ people.length === 1 ? 'name is' : 'names are' }} still here.
    </p>

    <template v-if="isNotReadable">
      <img
        v-if="address"
        :src="address"
        alt="Your photo of the receipt"
        class="mt-3.5 h-[190px] w-full rounded-md bg-muted object-contain"
      >
      <hr class="my-3.5 border-t-[1.5px] border-dashed">
      <p class="text-[13px]"><strong>What helps:</strong> put the receipt flat, use more light, and show all four edges.</p>
    </template>

    <!-- A new photo closes this step, so the guard of the steps opens the Photo page. -->
    <div role="group" aria-label="What to do next" class="mt-3.5 flex flex-col gap-1.5">
      <template v-if="isManualFirst">
        <Button size="lg" @click="emit('manual')">Enter the items by hand</Button>
        <Button variant="outline" @click="emit('retry')">Try the same photo again</Button>
        <BillPhotoPicker labels="again" />
      </template>
      <template v-else>
        <BillPhotoPicker labels="again" filled />
        <Button variant="outline" @click="emit('retry')">Try the same photo again</Button>
        <Button variant="outline" @click="emit('manual')">Enter the items by hand</Button>
      </template>
    </div>
  </div>
</template>
