import { createError, H3Error } from 'h3'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { parseReceiptResponse } from './receipt.ts'
import type { Receipt } from './receipt.ts'
import { MAX_FILE_BYTES, MAX_REQUEST_BYTES } from './parse-limits.ts'
import {
  parseBusyError,
  releaseParseSlot,
  tryAcquireParseSlot
} from './parse-inflight.ts'
import { parseMultipartBuffer, readCappedBody } from './read-capped-body.ts'
import { clientGoneSignal } from './client-gone.ts'
import { refundParseAdmission } from './parse-admission.ts'

/** The longest time that the handler waits for OpenRouter. */
const OPENROUTER_TIMEOUT_MS = 30_000

const systemPrompt = `
    You are a helpful assistant that act as a split bill assistant.

    You will be given an image of a receipt and need to extract all the items with their quantities and prices.
    Parse the receipt image and identify:
    1. All individual items with their names
    2. The quantity of each items
    3. The price of each items
    4. The total amount of the bill
    5. The tax amount of the bill
    6. The total amount of the bill

    Important: If no subtotal is shown, the listed price may represent the total cost for that item (quantity * unit price) rather than the price per unit.
    
    `

// validation schema for form data
const receiptFileSchema = z.object({
  name: z.literal('receipt'),
  filename: z.string().min(1, 'Filename is required'),
  type: z.enum(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'], {
    error: 'Only image files are allowed (JPEG, PNG, WebP)'
  }),
  data: z
    .instanceof(Buffer)
    .refine((buffer) => buffer.length > 0, 'File cannot be empty')
    .refine(
      (buffer) => buffer.length <= MAX_FILE_BYTES,
      'File size cannot exceed 10MB'
    )
})

/** Parses the capped body and returns the receipt image as base64. */
async function readReceiptImage(
  event: H3Event,
  raw: Buffer
): Promise<{ base64Image: string; mimeType: string }> {
  // read the multipart form data
  const formData = await parseMultipartBuffer(event, raw)
  if (!formData || formData.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Missing form data'
    })
  }

  // get the receipt file in the form data
  const receiptFile = formData.find((item) => item.name === 'receipt')
  if (!receiptFile || !receiptFile.data) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Missing receipt file'
    })
  }

  // validate the receipt file
  const validation = receiptFileSchema.safeParse(receiptFile)
  if (!validation.success) {
    if (import.meta.dev)
      console.log('validation error', validation.error.issues)
    const errorMessage = validation.error.issues[0]?.message ?? 'Invalid file'
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: errorMessage
    })
  }

  // convert the file buffer to base64
  return {
    base64Image: receiptFile.data.toString('base64'),
    mimeType: receiptFile.type || 'image/jpeg'
  }
}

/** `AbortSignal.timeout` rejects the fetch with a `TimeoutError`. */
function isTimeout(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'TimeoutError'
}

export interface ParseHandlerOptions {
  tryAcquire: () => boolean
  release: () => void
}

export interface ParseResult {
  message: 'OK'
  data: { receipt: Receipt }
}

/**
 * Returns the `/api/parse` handler. The order is the capped read, the
 * in-flight slot, the form parse, the abortable fetch, and the release.
 */
export function createParseHandler(
  options: ParseHandlerOptions
): (event: H3Event) => Promise<ParseResult> {
  return async (event) => {
    const clientGone = clientGoneSignal(event)
    try {
      // read before the slot: a slow upload holds no slot
      let raw: Buffer | undefined = await readCappedBody(
        event,
        MAX_REQUEST_BYTES
      )
      if (!options.tryAcquire()) {
        // a busy server does not use the caller's budget
        refundParseAdmission(event)
        throw parseBusyError(event)
      }
      try {
        const { base64Image, mimeType } = await readReceiptImage(event, raw)
        // drop the raw body: the fetch can hold the handler for up to 30 s
        raw = undefined

        // send completion request
        const response = await fetch(
          'https://openrouter.ai/api/v1/chat/completions',
          {
            headers: {
              Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': 'https://splitbill.wandana.dev',
              'X-Title': 'splitbill.wandana.dev'
            },
            method: 'POST',
            signal: AbortSignal.any([
              AbortSignal.timeout(OPENROUTER_TIMEOUT_MS),
              clientGone
            ]),
            body: JSON.stringify({
              model: process.env.COMPLETION_MODEL,
              max_tokens: 8192,
              // A receipt can show a name, a phone number, and digits of a card.
              // Use only providers that do not keep the photo.
              provider: { zdr: true, data_collection: 'deny' },
              messages: [
                { role: 'system', content: systemPrompt },
                {
                  role: 'user',
                  content: [
                    {
                      type: 'text',
                      text: 'Please parse this receipt image and extract all items with the quantities and prices.'
                    },
                    {
                      type: 'image_url',
                      image_url: {
                        url: `data:${mimeType};base64,${base64Image}`
                      }
                    }
                  ]
                }
              ],
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: 'receipt_details',
                  strict: true,
                  schema: {
                    type: 'object',
                    properties: {
                      items: {
                        type: 'array',
                        description: 'The list of items',
                        items: {
                          type: 'object',
                          properties: {
                            name: {
                              type: 'string',
                              description: 'The name of the item'
                            },
                            quantity: {
                              type: 'number',
                              description:
                                'The quantity of the item, if not available, set to 1'
                            },
                            price: {
                              type: 'number',
                              description:
                                'The price of the item, in full number without currency symbol'
                            }
                          },
                          additionalProperties: false,
                          required: ['name', 'quantity', 'price']
                        }
                      },
                      tax: {
                        type: 'number',
                        description:
                          'The tax amount of the bill, in full number without currency symbol, if not available, set to 0'
                      },
                      total: {
                        type: 'number',
                        description:
                          'The total amount of the bill, in full number without currency symbol'
                      }
                    },
                    additionalProperties: false,
                    required: ['items', 'tax', 'total']
                  }
                }
              }
            })
          }
        )

        // parse the completion response
        if (!response.ok) {
          const status = response.status
          const message =
            status === 401 || status === 403
              ? 'Receipt service authentication error'
              : status === 402 || status === 429
                ? 'Receipt service is temporarily unavailable, please try again later'
                : 'Receipt service error, please try again'
          if (import.meta.dev) {
            const openrouterResponse = await response.json()
            console.error(
              'openrouter non-ok',
              JSON.stringify(openrouterResponse, null, 2)
            )
          }
          throw createError({
            statusCode: 502,
            statusMessage: 'Bad Gateway',
            message
          })
        }

        const completion = await response.json()
        if (import.meta.dev) {
          console.log(
            'completion response',
            JSON.stringify(completion, null, 2)
          )
        }

        let receipt
        try {
          receipt = parseReceiptResponse(completion)
        } catch (parseErr) {
          if (import.meta.dev) {
            // 'length' tells that max_tokens cut the reply
            const finishReason = (
              completion as
                | { choices?: { finish_reason?: unknown }[] }
                | undefined
            )?.choices?.[0]?.finish_reason
            console.error(
              'receipt parse failed',
              parseErr,
              'finish_reason:',
              finishReason
            )
          }
          throw createError({
            statusCode: 422,
            statusMessage: 'Unprocessable Entity',
            message: "Couldn't read this receipt — try a clearer photo"
          })
        }

        return {
          message: 'OK',
          data: {
            receipt
          }
        }
      } finally {
        options.release()
      }
    } catch (error) {
      // the client is gone: no one reads the response, so do not log
      if (clientGone.aborted) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Bad Request',
          message: 'Client closed the request'
        })
      }
      // a slow upstream is an expected outcome, not a server fault
      if (isTimeout(error)) {
        throw createError({
          statusCode: 504,
          statusMessage: 'Gateway Timeout',
          message: 'The receipt service did not answer in time — please try again'
        })
      }
      // re-throw already-mapped HTTP errors (e.g. 400/413/422/502) without
      // logging — these are expected outcomes, not server faults
      if (error instanceof H3Error) {
        throw createError({
          statusCode: error.statusCode,
          statusMessage: error.statusMessage,
          message: error.message
        })
      }

      console.error('error POST /api/parse', error)
      throw createError({
        statusCode: 500,
        statusMessage: 'Internal Server Error',
        message: 'Internal server error'
      })
    }
  }
}

export const parseReceiptHandler = createParseHandler({
  tryAcquire: tryAcquireParseSlot,
  release: releaseParseSlot
})
