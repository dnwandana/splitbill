import type { Ref } from 'vue'

/** Tells if a text field of a step has the focus. The step frame writes it, and the consent bar reads it. */
export function useTyping(): Ref<boolean> {
  return useState('step-typing', () => false)
}
