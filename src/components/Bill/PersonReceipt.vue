<script lang="ts" setup>
import { computed } from 'vue'
import { AccordionHeader, AccordionTrigger } from 'reka-ui'
import { AccordionContent, AccordionItem } from '@/components/ui/accordion'
import { Separator } from '@/components/ui/separator'
import ChevronDownIcon from '@/components/Icon/ChevronDown.vue'
import { useBill } from '../../composables/useBill'
import { lineFraction, personShareText } from '../../utils/share-text'
import type { PersonShare } from '../../utils/split'

const props = defineProps<{ share: PersonShare; mode: 'fixed' | 'accordion' }>()
const emit = defineEmits<{ message: [text: string] }>()

const { people, format } = useBill()

const isAccordion = computed(() => props.mode === 'accordion')
const name = computed(() => people.value[props.share.index])
const text = computed(() => personShareText(props.share, { names: people.value, format }))
</script>

<template>
  <AccordionItem
    v-if="isAccordion"
    :value="String(share.index)"
    class="border-b border-dashed last:border-b-0"
  >
    <AccordionHeader as="h2">
      <AccordionTrigger class="group/person flex min-h-11 w-full items-center gap-3 text-left">
        <!-- A long name takes the full row, and the total goes below it. -->
        <span class="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span
            class="max-w-full min-w-0 text-[25px] leading-[1.1] font-bold tracking-[-0.025em] break-words"
            dir="auto"
          >{{ name }}</span>
          <span class="ml-auto font-mono text-[22px] font-bold min-w-0 text-end tabular-nums wrap-anywhere">{{ format(share.total) }}</span>
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          class="size-4 shrink-0 text-muted-foreground group-aria-expanded/person:rotate-180"
        />
      </AccordionTrigger>
    </AccordionHeader>

    <AccordionContent class="pb-0 text-[13px]">
      <Separator class="my-3.5 border-t-[1.5px] border-dashed bg-transparent data-[orientation=horizontal]:h-0" />
      <ul v-if="share.lines.length">
        <li v-for="line in share.lines" :key="line.itemIndex" class="flex items-baseline justify-between gap-3 py-0.5">
          <span class="min-w-0 break-words">
            <span dir="auto">{{ line.name }}</span>
            <span v-if="lineFraction(line)" class="text-muted-foreground">{{ ` ${lineFraction(line)}` }}</span>
          </span>
          <span class="font-mono min-w-0 text-end tabular-nums wrap-anywhere">{{ format(line.amount) }}</span>
        </li>
        <li v-if="share.tax > 0" class="flex items-baseline justify-between gap-3 py-0.5">
          <span>Tax and service</span>
          <span class="font-mono min-w-0 text-end tabular-nums wrap-anywhere">{{ format(share.tax) }}</span>
        </li>
      </ul>
      <p v-else class="text-muted-foreground">No items</p>
      <BillShareButton
        :label="`Send to ${name}`"
        :text="text"
        target="person"
        variant="link"
        class="mt-1.5"
        @message="emit('message', $event)"
      />
    </AccordionContent>
  </AccordionItem>

  <ReceiptPaper v-else>
    <div>
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2
          class="max-w-full min-w-0 text-[25px] leading-[1.1] font-bold tracking-[-0.025em] break-words"
          dir="auto"
        >{{ name }}</h2>
        <span class="ml-auto font-mono text-[22px] font-bold min-w-0 text-end tabular-nums wrap-anywhere">{{ format(share.total) }}</span>
      </div>

      <div class="text-[13px]">
        <Separator class="my-3.5 border-t-[1.5px] border-dashed bg-transparent data-[orientation=horizontal]:h-0" />
        <ul v-if="share.lines.length">
          <li v-for="line in share.lines" :key="line.itemIndex" class="flex items-baseline justify-between gap-3 py-0.5">
            <span class="min-w-0 break-words">
              <span dir="auto">{{ line.name }}</span>
              <span v-if="lineFraction(line)" class="text-muted-foreground">{{ ` ${lineFraction(line)}` }}</span>
            </span>
            <span class="font-mono min-w-0 text-end tabular-nums wrap-anywhere">{{ format(line.amount) }}</span>
          </li>
          <li v-if="share.tax > 0" class="flex items-baseline justify-between gap-3 py-0.5">
            <span>Tax and service</span>
            <span class="font-mono min-w-0 text-end tabular-nums wrap-anywhere">{{ format(share.tax) }}</span>
          </li>
        </ul>
        <p v-else class="text-muted-foreground">No items</p>
        <BillShareButton
          :label="`Send to ${name}`"
          :text="text"
          target="person"
          variant="link"
          class="mt-1.5"
          @message="emit('message', $event)"
        />
      </div>
    </div>
  </ReceiptPaper>
</template>
