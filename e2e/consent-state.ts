/** The pages of the tests have this origin. The fixture sends it to the local server. */
export const CONSENT_ORIGIN = 'https://splitbill.wandana.dev'

const stored = (name: string, value: string) => ({
  cookies: [],
  origins: [{ origin: CONSENT_ORIGIN, localStorage: [{ name, value }] }]
})

export const NO_ANSWER = { cookies: [], origins: [] }
export const ANSWERED_NO = stored('umami.disabled', '1')
export const ANSWERED_YES = stored('splitbill.consent', 'yes')
