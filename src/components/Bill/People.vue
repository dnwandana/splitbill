<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { useBill, type NameResult } from '../../composables/useBill'
import { useStep } from '../../composables/useStep'

const MESSAGES: Record<Exclude<NameResult, 'ok'>, string> = {
  empty: 'Type a name.',
  'too-long': 'A name can have 40 characters or fewer.',
  duplicate: 'This name is in the list already.',
  full: 'A bill can have 20 people or fewer.'
}

const {
  people, newName, parse, facts, isManual, addPerson, renamePerson, removePerson, retryPhoto, startManual, completeStep
} = useBill()
const { go } = useStep()

const id = useId()
const form = useTemplateRef<HTMLFormElement>('form')
const list = useTemplateRef<HTMLUListElement>('list')
const status = useTemplateRef<HTMLDivElement>('status')

const addError = ref('')

/** Each draft uses the same index as the person whose name is being edited. */
interface Draft { text: string, error?: string }
const drafts = ref<(Draft | undefined)[]>([])

/** Manual entry skips receipt errors. */
const failure = computed(() => parse.value.status === 'failed' && !isManual.value ? parse.value.reason : null)

/** From 5 people, the list shows two soft columns. */
const isMany = computed(() => people.value.length >= 5)

const segmenter = new Intl.Segmenter()
/** Returns the first character as the user sees it, so an emoji stays complete. */
const initial = (name: string) => segmenter.segment(name).containing(0)?.segment

const message = ref('')

function announce() {
  const { status } = parse.value
  message.value
    = status === 'reading' ? 'The app reads the receipt.' : status === 'done' ? 'The receipt is ready.' : ''
}

// A screen reader reads only a change, so the text comes after the mount.
onMounted(() => {
  if (parse.value.status === 'reading') announce()
})

watch(
  () => parse.value.status,
  () => {
    // The end of the parse removes the button, so the area takes its focus.
    if (status.value?.contains(document.activeElement)) status.value.focus()
    announce()
  }
)

const addField = () => form.value?.querySelector('input')
const nameField = (index: number) => list.value?.querySelectorAll('input')[index]

function add() {
  const result = addPerson(newName.value)
  addError.value = result === 'ok' ? '' : MESSAGES[result]
  if (result === 'ok') newName.value = ''
  addField()?.focus()
}

function edit(index: number, text: string | number) {
  drafts.value[index] = { ...drafts.value[index], text: String(text) }
}

function rename(index: number) {
  const draft = drafts.value[index]
  if (!draft) return
  const result = draft.text === people.value[index] ? 'ok' : renamePerson(index, draft.text)
  drafts.value[index] = result === 'ok' ? undefined : { ...draft, error: MESSAGES[result] }
}

async function remove(index: number) {
  // Commit a focused draft before the name indexes change.
  list.value?.querySelector<HTMLInputElement>('input:focus')?.blur()
  drafts.value.splice(index, 1)
  removePerson(index)
  await nextTick()
  const buttons = list.value?.querySelectorAll('button')
  const next = buttons?.[Math.min(index, buttons.length - 1)] ?? addField()
  next?.focus()
}

function retry() {
  retryPhoto()
  // The button goes away, so the area takes its focus.
  status.value?.focus()
}

async function enterByHand() {
  startManual()
  await nextTick()
  addField()?.focus()
}

/** Goes to Review, or says what is missing. */
async function check() {
  const wrong = drafts.value.findIndex(draft => draft?.error)
  if (wrong >= 0) return nameField(wrong)?.focus()
  // Include a pending name even if the user skipped Add.
  if (newName.value.trim()) {
    add()
    if (addError.value) return
  }
  if (people.value.length === 0) {
    addError.value = 'Add one name or more.'
    return addField()?.focus()
  }
  // The failure is on the screen already, so there is no live text.
  if (failure.value) return status.value?.focus()
  if (!facts.value.isRead) {
    status.value?.focus()
    // A screen reader reads only a change, so clear the text before a second tap.
    message.value = ''
    await nextTick()
    message.value = 'The receipt is not ready. Wait, or enter the items by hand.'
    return
  }
  completeStep('people')
  void go('review')
}
</script>

<template>
  <StepShell title="Who is at the table?" :message="message" wide>
    <div class="mt-3 grid grid-cols-1 items-start gap-x-[18px] gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <div class="min-w-0">
        <form ref="form" novalidate @submit.prevent="add">
          <Field>
            <FieldLabel :for="`${id}-add`" class="sr-only">Add a name</FieldLabel>
            <div class="flex gap-2">
              <Input
                :id="`${id}-add`"
                v-model="newName"
                class="flex-1"
                placeholder="Add a name"
                autocomplete="off"
                dir="auto"
                :aria-invalid="addError ? 'true' : undefined"
                :aria-describedby="addError ? `${id}-add-error` : undefined"
              />
              <Button type="submit" variant="ghost" class="px-2.5 font-bold">Add</Button>
            </div>
            <FieldError v-if="addError" :id="`${id}-add-error`">{{ addError }}</FieldError>
          </Field>
        </form>

        <Separator v-if="(!isManual && parse.status === 'reading') || failure" class="my-4" />

        <div ref="status" tabindex="-1">
          <template v-if="!isManual && parse.status === 'reading'">
            <BillReadingProgress :started-at="parse.startedAt" />
            <Button variant="ghost" class="-ml-4 text-muted-foreground underline underline-offset-4" @click="enterByHand">
              Enter the items by hand
            </Button>
          </template>
          <BillParseFailed v-else-if="failure" :reason="failure" @retry="retry" @manual="enterByHand" />
        </div>
      </div>

      <ReceiptPaper class="min-w-0 text-[15px] leading-snug">
        <p v-if="people.length" class="text-[13px] text-muted-foreground">
          {{ people.length }} {{ people.length === 1 ? 'person' : 'people' }}
        </p>

        <div class="people-list" :class="{ 'mt-2': people.length }">
          <ul ref="list" class="people-grid grid gap-2" :class="isMany ? 'people-grid--many' : 'grid-cols-1'">
            <!-- The key is the index, so a new name does not replace the field that has the focus. -->
            <li v-for="(name, index) in people" :key="index" class="min-w-0">
              <div
                class="flex items-center rounded-[10px]"
                :class="isMany ? 'person-tint min-h-[46px] pl-1' : 'min-h-14 gap-2 border-[1.5px] py-1 pr-1 pl-3'"
                :data-person="(index % 8) + 1"
                dir="auto"
              >
                <span
                  aria-hidden="true"
                  :class="isMany
                    ? 'hidden'
                    : 'person-tint flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold'"
                  :data-person="(index % 8) + 1"
                >{{ initial(name) }}</span>
                <Input
                  :model-value="drafts[index]?.text ?? name"
                  class="min-w-0 flex-1 border-transparent bg-transparent px-2 font-bold text-ellipsis focus:border-input focus:bg-card focus:text-foreground focus-visible:ring-offset-0"
                  autocomplete="off"
                  dir="auto"
                  :aria-label="`Name of person ${index + 1}`"
                  :aria-invalid="drafts[index]?.error ? 'true' : undefined"
                  :aria-describedby="drafts[index]?.error ? `${id}-name-${index}` : undefined"
                  @update:model-value="edit(index, $event)"
                  @keydown.enter.prevent="rename(index)"
                  @blur="rename(index)"
                />
                <Button
                  variant="ghost"
                  :size="isMany ? 'icon' : 'sm'"
                  :class="isMany ? 'text-[19px] font-normal' : 'text-muted-foreground'"
                  :aria-label="`Remove ${name}`"
                  @mousedown.prevent
                  @click="remove(index)"
                >
                  {{ isMany ? '×' : 'Remove' }}
                </Button>
              </div>
              <FieldError v-if="drafts[index]?.error" :id="`${id}-name-${index}`" class="mt-1">
                {{ drafts[index]?.error }}
              </FieldError>
            </li>
          </ul>
        </div>
      </ReceiptPaper>
    </div>

    <template #bottom>
      <Button size="lg" @click="check">Check the items</Button>
    </template>
  </StepShell>
</template>

<style scoped>
.people-list {
  container-type: inline-size;
}

.people-grid--many {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.people-grid--many > li:has(input:focus) {
  grid-column: 1 / -1;
}

@container (max-width: 16rem) {
  .people-grid--many {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
