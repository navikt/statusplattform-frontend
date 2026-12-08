import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import SubscriptionModal, { VERIFICATION_TTL_MS } from "../components/StatusPage/SubscriptionModal"
import { Service } from "../types/types"

const services = [{ id: "svc-1", name: "Tjeneste 1" }] as Service[]
const user = { name: "Ansatt", navIdent: "A123456", email: "ansatt@nav.no", adminAccess: false }

const fakeResponse = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => {
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (name: string) => lower[name.toLowerCase()] ?? null },
        json: async () => body,
        text: async () => JSON.stringify(body),
    }
}

const fetchMock = jest.fn()
const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body)
const urlOf = (call: number) => fetchMock.mock.calls[call][0]

beforeAll(() => {
    HTMLDialogElement.prototype.showModal = jest.fn(function () { this.open = true })
    HTMLDialogElement.prototype.close = jest.fn(function () { this.open = false })
})

beforeEach(() => {
    fetchMock.mockReset()
    global.fetch = fetchMock as any
})

afterEach(() => jest.restoreAllMocks())

const renderModal = (props = {}) =>
    render(<SubscriptionModal isOpen onClose={jest.fn()} services={services} user={user} {...props} />)

const sendCode = async () => {
    fireEvent.click(screen.getByRole("button", { name: /Send bekreftelseskode/ }))
    await screen.findByLabelText("Bekreftelseskode")
}

const verifyCode = async (code = "012345") => {
    fireEvent.change(screen.getByLabelText("Bekreftelseskode"), { target: { value: code } })
    fireEvent.click(screen.getByRole("button", { name: /Bekreft kode/ }))
}

test("logged-in users must verify OTP; code is sent as string and token is used once without isInternal", async () => {
    fetchMock
        .mockResolvedValueOnce(fakeResponse(200))
        .mockResolvedValueOnce(fakeResponse(200, { verified: true, verificationToken: "proof-1" }))
        .mockResolvedValueOnce(fakeResponse(200))
    renderModal()

    expect(screen.getByLabelText("E-postadresse")).toHaveValue("ansatt@nav.no")
    await sendCode()
    expect(urlOf(0)).toBe("/api/subscriptions/send-otp")
    expect(bodyOf(0)).toEqual({ email: "ansatt@nav.no" })

    await verifyCode("012345")
    await screen.findByText("Velg tjenester")
    expect(bodyOf(1)).toEqual({ email: "ansatt@nav.no", code: "012345" })

    fireEvent.click(screen.getByRole("button", { name: /Lagre abonnement/ }))
    await screen.findByText("Abonnement lagret!")
    expect(urlOf(2)).toBe("/api/subscriptions")
    expect(bodyOf(2)).toEqual({ email: "ansatt@nav.no", serviceIds: ["svc-1"], verificationToken: "proof-1" })
})

test("wrong OTP shows error and stays on verify step", async () => {
    fetchMock
        .mockResolvedValueOnce(fakeResponse(200))
        .mockResolvedValueOnce(fakeResponse(400, { status: 400, message: "x", requestId: "r" }))
    renderModal()
    await sendCode()
    await verifyCode("111111")

    expect(await screen.findByRole("alert")).toHaveTextContent(/Koden er feil eller utløpt/)
    expect(screen.getByLabelText("Bekreftelseskode")).toHaveValue("")
})

test("expired or reused proof (400) on submit requires a new OTP", async () => {
    fetchMock
        .mockResolvedValueOnce(fakeResponse(200))
        .mockResolvedValueOnce(fakeResponse(200, { verified: true, verificationToken: "proof-1" }))
        .mockResolvedValueOnce(fakeResponse(400, { status: 400, message: "x", requestId: "r" }))
    renderModal()
    await sendCode()
    await verifyCode()
    await screen.findByText("Velg tjenester")

    fireEvent.click(screen.getByRole("button", { name: /Lagre abonnement/ }))

    expect(await screen.findByRole("alert")).toHaveTextContent(/Be om en ny kode/)
    expect(screen.getByLabelText("E-postadresse")).toBeInTheDocument()
})

test("proof is not submitted after it has expired client-side", async () => {
    fetchMock
        .mockResolvedValueOnce(fakeResponse(200))
        .mockResolvedValueOnce(fakeResponse(200, { verified: true, verificationToken: "proof-1" }))
    renderModal()
    await sendCode()
    await verifyCode()
    await screen.findByText("Velg tjenester")

    const later = Date.now() + VERIFICATION_TTL_MS
    jest.spyOn(Date, "now").mockReturnValue(later)
    fireEvent.click(screen.getByRole("button", { name: /Lagre abonnement/ }))

    expect(await screen.findByRole("alert")).toHaveTextContent(/utløpt/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
})

test("rate limiting respects Retry-After and disables resending", async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse(429, { status: 429, message: "x", requestId: "r" }, { "Retry-After": "90" }))
    renderModal()

    fireEvent.click(screen.getByRole("button", { name: /Send bekreftelseskode/ }))

    expect(await screen.findByRole("alert")).toHaveTextContent(/Vent 2 minutter/)
    const button = screen.getByRole("button", { name: /Send bekreftelseskode/ })
    expect(button).toBeDisabled()
    expect(button).toHaveTextContent(/vent 2 minutter/)
    fireEvent.click(button)
    expect(fetchMock).toHaveBeenCalledTimes(1)
})

test("server errors expose requestId", async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse(500, { status: 500, message: "x", requestId: "req-42" }))
    renderModal()
    fireEvent.click(screen.getByRole("button", { name: /Send bekreftelseskode/ }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Feilsøkings-ID: req-42")
})
