export interface ApiErrorBody {
    status?: number
    message?: string
    requestId?: string
}

export class ApiError extends Error {
    public readonly status: number
    public readonly requestId?: string
    public readonly retryAfterSeconds?: number

    public constructor(
        status: number,
        message: string,
        options: { requestId?: string; retryAfterSeconds?: number } = {}
    ) {
        super(message)
        this.name = "ApiError"
        this.status = status
        this.requestId = options.requestId
        this.retryAfterSeconds = options.retryAfterSeconds
    }
}

export const isApiError = (error: unknown): error is ApiError =>
    error instanceof ApiError

/**
 * Retry-After kan være antall sekunder eller en HTTP-dato.
 */
export const parseRetryAfter = (
    value: string | null | undefined,
    now: number = Date.now()
): number | undefined => {
    if (!value) return undefined
    const trimmed = value.trim()
    if (/^\d+$/.test(trimmed)) {
        return parseInt(trimmed, 10)
    }
    const date = Date.parse(trimmed)
    if (isNaN(date)) return undefined
    return Math.max(0, Math.ceil((date - now) / 1000))
}

const extractErrorBody = (body: unknown): ApiErrorBody => {
    if (!body || typeof body !== "object") return {}
    const candidate = body as Record<string, unknown>
    // Eldre proxy-svar pakket feilen inn i { error: ... }
    const inner =
        candidate.error && typeof candidate.error === "object"
            ? (candidate.error as Record<string, unknown>)
            : candidate
    return {
        status: typeof inner.status === "number" ? inner.status : undefined,
        message: typeof inner.message === "string" ? inner.message : undefined,
        requestId:
            typeof inner.requestId === "string" ? inner.requestId : undefined,
    }
}

export const toApiError = async (response: Response): Promise<ApiError> => {
    let body: ApiErrorBody = {}
    try {
        const text = await response.text()
        body = text ? extractErrorBody(JSON.parse(text)) : {}
    } catch {
        body = {}
    }
    return new ApiError(
        response.status,
        body.message || `Forespørselen feilet med status ${response.status}`,
        {
            requestId: body.requestId || response.headers.get("x-request-id") || undefined,
            retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
        }
    )
}

export const formatWaitTime = (seconds: number): string => {
    if (seconds < 60) {
        return `${seconds} sekund${seconds === 1 ? "" : "er"}`
    }
    const minutes = Math.ceil(seconds / 60)
    return `${minutes} minutt${minutes === 1 ? "" : "er"}`
}

export type StatusMessages = Partial<Record<number, string>>

const defaultMessages: Record<number, string> = {
    400: "Forespørselen inneholder ugyldige eller manglende verdier.",
    401: "Du er ikke logget inn, eller innloggingen har utløpt. Logg inn på nytt for å fortsette.",
    403: "Du har ikke tilgang til dette. Ta kontakt med en administrator dersom du mener du burde ha tilgang.",
    404: "Ressursen finnes ikke eller er ikke tilgjengelig.",
    409: "Handlingen er i konflikt med eksisterende eller refererte data.",
    429: "Du har sendt for mange forespørsler.",
}

const genericMessage = "Noe gikk galt. Prøv igjen senere."

/**
 * Lager en brukervennlig feilmelding basert på statuskoden.
 * Teksten i backendens message brukes bevisst ikke til logikk.
 */
export const getUserErrorMessage = (
    error: unknown,
    overrides: StatusMessages = {}
): string => {
    if (!isApiError(error)) {
        return overrides[0] || genericMessage
    }
    const { status, retryAfterSeconds, requestId } = error
    let message = overrides[status] || defaultMessages[status]

    if (status === 429) {
        message = message || defaultMessages[429]
        if (retryAfterSeconds !== undefined) {
            message += ` Vent ${formatWaitTime(retryAfterSeconds)} før du prøver igjen.`
        }
    }

    if (!message) {
        message = overrides[500] || genericMessage
    }

    if (status >= 500 && requestId) {
        message += ` Feilsøkings-ID: ${requestId}`
    }
    return message
}
