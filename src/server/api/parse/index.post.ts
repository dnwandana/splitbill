import { parseAdmission } from '../../utils/parse-admission'
import { parseReceiptHandler } from '../../utils/parse-handler'

// The hook runs only when the router selects this handler, so every
// spelling of the path gets the same checks.
export default defineEventHandler({
  onRequest: [parseAdmission],
  handler: parseReceiptHandler
})
