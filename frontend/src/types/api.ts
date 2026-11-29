export type ApiEnvelope<T> = {
  success?: boolean
  status?: string
  data?: T
  error?: string
  message?: string
}

export type ApiError = {
  message: string
  status?: number
}

export type RequestOptions = {
  signal?: AbortSignal
  timeoutMs?: number
  unwrapData?: boolean
  /** HTTP error statuses whose JSON body is still a valid status payload (for example 503 "unavailable"). */
  acceptStatuses?: number[]
}
