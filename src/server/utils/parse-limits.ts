/** Max size of the receipt file part. The browser sends a smaller copy of the photo, far below this limit. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

/** Max size of the whole multipart body: the file plus room for the form overhead. */
export const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024
