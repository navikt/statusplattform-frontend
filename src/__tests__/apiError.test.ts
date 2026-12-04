/** @jest-environment node */
import { ApiError, getUserErrorMessage, parseRetryAfter, toApiError } from "../utils/apiError"

test("parseRetryAfter supports seconds and HTTP dates", () => {
    expect(parseRetryAfter("120")).toBe(120)
    const now = Date.parse("2026-01-01T00:00:00Z")
    expect(parseRetryAfter("Thu, 01 Jan 2026 00:01:30 GMT", now)).toBe(90)
    expect(parseRetryAfter("tull")).toBeUndefined()
    expect(parseRetryAfter(null)).toBeUndefined()
})

test("toApiError reads the JSON error format and Retry-After", async () => {
    const response = new Response(
        JSON.stringify({ status: 429, message: "x", requestId: "req-1" }),
        { status: 429, headers: { "Retry-After": "30" } }
    )
    const error = await toApiError(response)
    expect(error.status).toBe(429)
    expect(error.requestId).toBe("req-1")
    expect(error.retryAfterSeconds).toBe(30)
})

test("toApiError tolerates non-JSON bodies", async () => {
    const error = await toApiError(new Response("<html>", { status: 502 }))
    expect(error.status).toBe(502)
    expect(error.requestId).toBeUndefined()
})

test("messages are based on status code, not backend message text", () => {
    const misleading = "Forespørselen inneholder ugyldige eller manglende verdier."
    expect(getUserErrorMessage(new ApiError(403, misleading))).toMatch(/ikke tilgang/)
    expect(getUserErrorMessage(new ApiError(404, misleading))).toMatch(/finnes ikke/)
    expect(getUserErrorMessage(new ApiError(409, misleading))).toMatch(/konflikt/)
    expect(getUserErrorMessage(new ApiError(401, misleading))).toMatch(/Logg inn/)
    expect(getUserErrorMessage(new ApiError(429, misleading, { retryAfterSeconds: 120 }))).toMatch(/Vent 2 minutter/)
    expect(getUserErrorMessage(new ApiError(500, misleading, { requestId: "abc" }))).toMatch(/Feilsøkings-ID: abc/)
    expect(getUserErrorMessage(new ApiError(400, "x"), { 400: "Egen tekst" })).toBe("Egen tekst")
})
