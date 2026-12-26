export type ShareOutcome = 'sheet' | 'copy' | 'cancelled' | 'failed'

/** Copies the text to the clipboard. Never rejects. */
export async function copyText(text: string, nav: Pick<Navigator, 'clipboard'>): Promise<'copy' | 'failed'> {
  try {
    // A page without HTTPS has no clipboard, so this call throws.
    await nav.clipboard.writeText(text)
    return 'copy'
  } catch {
    return 'failed'
  }
}

/** Opens the share sheet with the text. Copies the text when the sheet is not available. */
export async function shareText(
  text: string,
  nav: Pick<Navigator, 'share' | 'clipboard'>,
  isCurrent: () => boolean = () => true
): Promise<ShareOutcome> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ text })
      return 'sheet'
    } catch (error) {
      // The user closed the sheet, or a sheet is open already. A copy is not wanted then.
      const name = (error as Error | undefined)?.name
      if (!isCurrent() || name === 'AbortError' || name === 'InvalidStateError') return 'cancelled'
    }
  }
  return copyText(text, nav)
}
