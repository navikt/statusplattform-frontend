import type { IncomingMessage } from "http"
import type { NextApiResponse } from "next"
import { resolveBackendAuthorization } from "../pages/api/utils/authHelper"

// Backendens interne serviceadresse. Leses kun på serveren; NEXT_PUBLIC_BACKENDPATH
// støttes som fallback for lokal utvikling.
export const getBackendPath = () =>
    process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_BACKENDPATH

const FORWARDED_RESPONSE_HEADERS = ["retry-after", "x-request-id"]

export const sendProxyError = (
    res: NextApiResponse,
    status: number,
    message: string
) => {
    res.setHeader("Cache-Control", "no-store")
    res.status(status).json({ status, message })
}

/**
 * Videresender backend-svaret uendret (status, JSON-feilformat, Retry-After).
 * Svarene caches aldri, slik at interne data ikke blir liggende i nettleserens cache.
 */
export const forwardBackendResponse = async (
    backendResponse: Response,
    res: NextApiResponse
) => {
    res.setHeader("Cache-Control", "no-store")
    for (const header of FORWARDED_RESPONSE_HEADERS) {
        const value = backendResponse.headers.get(header)
        if (value) res.setHeader(header, value)
    }

    const text = await backendResponse.text()
    if (!text) {
        res.status(backendResponse.status).end()
        return
    }

    try {
        res.status(backendResponse.status).json(JSON.parse(text))
    } catch {
        if (backendResponse.ok) {
            res.status(backendResponse.status).send(text)
        } else {
            res.status(backendResponse.status).json({
                status: backendResponse.status,
                message: "Ukjent feil fra backend",
            })
        }
    }
}

/**
 * Server-side kall mot backend (getServerSideProps). Sender med OBO-token for
 * innloggede brukere slik at interne data kan hentes. Ved ugyldig innlogging
 * hentes offentlige data anonymt.
 */
export const fetchBackend = async (
    req: IncomingMessage | undefined,
    endPath: string,
    init: RequestInit = {}
): Promise<Response> => {
    const auth = await resolveBackendAuthorization(req?.headers?.authorization)
    const authHeaders = auth.ok ? auth.headers : {}
    return fetch(`${getBackendPath()}${endPath}`, {
        ...init,
        headers: {
            ...(init.headers as Record<string, string>),
            ...authHeaders,
        },
    })
}
