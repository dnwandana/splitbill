import { computed, onMounted, watch } from 'vue'
import { useBill, type BillContext } from './useBill.ts'
import { previousStep, resolveStep, type Step } from '../utils/steps.ts'

/** Returns the location of a step. The start page has no query. */
const locationOf = (step: Step) =>
  step === 'start' ? { path: '/' } : { path: '/', query: { step } }

/** Returns the current step and the actions that change it. */
export function useStep() {
  const bill = useBill()
  const route = useRoute()
  const router = useRouter()

  // The bill is empty on the server and during hydration, so both give `start`.
  const step = computed(() => resolveStep(route.query.step, bill.facts.value))

  return {
    step,
    async go(next: Step): Promise<void> {
      await router.push(locationOf(next))
    },
    back(): void {
      // vue-router writes `back` only for an entry of the app, so the user stays in the app.
      if (typeof window.history.state?.back === 'string') router.back()
      else void router.replace(locationOf(previousStep(step.value, bill.isManual.value)))
    },
    async leaveToStart(): Promise<void> {
      await router.replace(locationOf('start'))
    }
  }
}

// Only the browser writes these values, because the server shares a module between visitors.
let guardedBill: BillContext | null = null
/** The step that the wizard showed last. The `/privacy` page has no step. */
let lastStep: Step = 'start'

/** Asks the browser to warn, because a reload or a close loses the bill. */
function warnBeforeLeave(event: BeforeUnloadEvent): void {
  if (guardedBill?.hasItems.value && lastStep !== 'results') event.preventDefault()
}

/**
 * Changes the URL when its step is not open for the bill.
 * It also warns before the browser leaves a bill that has no results yet.
 */
export function useStepGuard(): void {
  const bill = useBill()
  const route = useRoute()
  const router = useRouter()

  // Only the browser changes the URL, after the hydration.
  onMounted(() => {
    // The listener stays after the unmount, because the bill also exists on `/privacy`.
    if (!guardedBill) window.addEventListener('beforeunload', warnBeforeLeave)
    guardedBill = bill

    watch(
      [() => route.query.step, bill.facts],
      ([requested, facts]) => {
        if (route.path !== '/') return
        const step = resolveStep(requested, facts)
        lastStep = step
        const query = step === 'start' ? undefined : step
        if (requested === query) return
        const { back } = window.history.state ?? {}
        const entry = typeof back === 'string' ? router.resolve(back) : null
        // A second entry for the same step makes the next tap on Back do nothing.
        if (entry?.path === '/' && entry.query.step === query) router.back()
        // `replace` adds no entry to the history.
        else void router.replace(locationOf(step))
      },
      { immediate: true }
    )
  })
}
