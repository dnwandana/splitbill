/** Max size of the receipt file part. The client check uses the same value. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

/** Max size of the whole multipart body: the file plus room for the form overhead. */
export const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024
