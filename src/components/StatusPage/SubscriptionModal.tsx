import { useEffect, useRef, useState } from "react"
import styled from "styled-components"
import { Modal, Button, TextField, Checkbox, Alert, Heading, BodyShort } from "@navikt/ds-react"
import { Service } from "../../types/types"
import { UserData } from "../../types/userData"
import { formatWaitTime, getUserErrorMessage, toApiError } from "../../utils/apiError"
import { useCooldown } from "../../hooks/useCooldown"

interface SubscriptionModalProps {
    isOpen: boolean
    onClose: () => void
    services: Service[]
    user?: UserData
}

type Step = "email" | "verify" | "preferences" | "success"

interface Verification {
    token: string
    email: string
    expiresAt: number
}

// Beviset utløper ti minutter etter at OTP-koden ble opprettet. Litt margin for klokke/nettverk.
export const VERIFICATION_TTL_MS = 10 * 60 * 1000
const VERIFICATION_SAFETY_MARGIN_MS = 30 * 1000
const DEFAULT_RETRY_AFTER_SECONDS = 60

const OTP_PATTERN = /^\d{6}$/

const isValidEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

const SubscriptionModal = ({ isOpen, onClose, services, user }: SubscriptionModalProps) => {
    const [email, setEmail] = useState("")
    const [otpCode, setOtpCode] = useState("")
    const [selectedServices, setSelectedServices] = useState<string[]>([])
    const [notificationChannels, setNotificationChannels] = useState({
        email: true,
        slack: false,
        teams: false,
    })
    const [step, setStep] = useState<Step>("email")
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")
    const [info, setInfo] = useState("")

    // Verifiseringsbeviset holdes kun i minnet, aldri i URL, storage eller logger.
    const verificationRef = useRef<Verification | null>(null)
    const otpRequestedAtRef = useRef<number | null>(null)

    const sendCooldown = useCooldown()
    const verifyCooldown = useCooldown()
    const submitCooldown = useCooldown()

    useEffect(() => {
        if (isOpen && !email && user?.email) {
            setEmail(user.email)
        }
    }, [isOpen, user?.email])

    const clearVerification = () => {
        verificationRef.current = null
    }

    const changeEmail = (value: string) => {
        if (value !== email) {
            clearVerification()
            otpRequestedAtRef.current = null
            setOtpCode("")
            verifyCooldown.reset()
        }
        setEmail(value)
    }

    const requireNewVerification = (message: string) => {
        clearVerification()
        otpRequestedAtRef.current = null
        setOtpCode("")
        setInfo("")
        setError(message)
        setStep("email")
    }

    const handleSendOtp = async () => {
        if (!email || !isValidEmail(email)) {
            setError("Vennligst oppgi en gyldig e-postadresse")
            return
        }
        if (sendCooldown.secondsLeft > 0) return

        const isResend = step === "verify"
        setLoading(true)
        setError("")
        setInfo("")
        clearVerification()
        setOtpCode("")

        const requestedAt = Date.now()
        try {
            const response = await fetch("/api/subscriptions/send-otp", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            })

            if (response.ok) {
                otpRequestedAtRef.current = requestedAt
                verifyCooldown.reset()
                setStep("verify")
                if (isResend) setInfo("En ny kode er sendt.")
                return
            }

            const apiError = await toApiError(response)
            if (apiError.status === 429) {
                sendCooldown.start(apiError.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS)
            }
            setError(
                getUserErrorMessage(apiError, {
                    400: "Vennligst oppgi en gyldig e-postadresse.",
                    429: "Du har bedt om for mange koder til denne e-postadressen.",
                })
            )
        } catch {
            setError("En feil oppstod. Prøv igjen senere.")
        } finally {
            setLoading(false)
        }
    }

    const handleOtpVerify = async () => {
        if (!OTP_PATTERN.test(otpCode)) {
            setError("Vennligst oppgi en gyldig 6-sifret kode")
            return
        }
        if (verifyCooldown.secondsLeft > 0) return

        setLoading(true)
        setError("")
        setInfo("")

        try {
            const response = await fetch("/api/subscriptions/verify-otp", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                // Koden sendes som streng slik at innledende nuller bevares.
                body: JSON.stringify({ email, code: otpCode }),
            })

            if (response.ok) {
                const data = await response.json().catch(() => ({}))
                if (data?.verified === true && typeof data.verificationToken === "string") {
                    const requestedAt = otpRequestedAtRef.current ?? Date.now()
                    verificationRef.current = {
                        token: data.verificationToken,
                        email,
                        expiresAt: requestedAt + VERIFICATION_TTL_MS - VERIFICATION_SAFETY_MARGIN_MS,
                    }
                    setOtpCode("")
                    if (selectedServices.length === 0) {
                        setSelectedServices(services.map((s) => s.id || "").filter(Boolean))
                    }
                    setStep("preferences")
                } else {
                    setOtpCode("")
                    setError("Koden er feil. Prøv igjen, eller be om en ny kode.")
                }
                return
            }

            const apiError = await toApiError(response)
            setOtpCode("")
            if (apiError.status === 429) {
                verifyCooldown.start(apiError.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS)
            }
            setError(
                getUserErrorMessage(apiError, {
                    400: "Koden er feil eller utløpt. Prøv igjen, eller be om en ny kode. Etter tre feilforsøk må du be om en ny kode.",
                    429: "For mange forsøk med denne koden. Be om en ny kode.",
                })
            )
        } catch {
            setError("En feil oppstod. Prøv igjen senere.")
        } finally {
            setLoading(false)
        }
    }

    const handleSubscriptionCreate = async () => {
        if (selectedServices.length === 0) {
            setError("Velg minst én tjeneste å abonnere på")
            return
        }
        if (submitCooldown.secondsLeft > 0) return

        const verification = verificationRef.current
        if (!verification || verification.email !== email || Date.now() >= verification.expiresAt) {
            requireNewVerification("Bekreftelsen av e-postadressen har utløpt. Be om en ny kode for å fortsette.")
            return
        }

        setLoading(true)
        setError("")
        setInfo("")

        try {
            const response = await fetch("/api/subscriptions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email,
                    serviceIds: selectedServices,
                    verificationToken: verification.token,
                }),
            })

            if (response.ok) {
                clearVerification()
                otpRequestedAtRef.current = null
                setStep("success")
                return
            }

            const apiError = await toApiError(response)
            if (apiError.status === 400) {
                // Beviset er ugyldig, utløpt eller allerede brukt (eller forespørselen var ugyldig).
                requireNewVerification(
                    "Bekreftelsen er ugyldig, utløpt eller allerede brukt. Be om en ny kode og prøv igjen."
                )
                return
            }
            if (apiError.status === 429) {
                submitCooldown.start(apiError.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS)
            }
            setError(
                getUserErrorMessage(apiError, {
                    404: "En eller flere av de valgte tjenestene finnes ikke eller er ikke tilgjengelige.",
                    409: "Abonnementet er i konflikt med eksisterende data. Prøv igjen.",
                    500: "Kunne ikke opprette abonnement. Prøv igjen senere.",
                })
            )
        } catch {
            setError("En feil oppstod. Prøv igjen senere.")
        } finally {
            setLoading(false)
        }
    }

    const handleClose = () => {
        clearVerification()
        otpRequestedAtRef.current = null
        setStep("email")
        setEmail("")
        setOtpCode("")
        setSelectedServices([])
        setError("")
        setInfo("")
        onClose()
    }

    const waitLabel = (seconds: number) => ` (vent ${formatWaitTime(seconds)})`

    return (
        <Modal open={isOpen} onClose={handleClose} header={{ heading: "Abonner på statusoppdateringer" }}>
            <Modal.Body>
                {error && (
                    <Alert variant="error" role="alert" style={{ marginBottom: "1rem" }}>
                        {error}
                    </Alert>
                )}
                {info && !error && (
                    <Alert variant="info" role="status" style={{ marginBottom: "1rem" }}>
                        {info}
                    </Alert>
                )}

                {step === "email" && (
                    <EmailStep>
                        <BodyShort spacing>
                            Få varsler om driftsmeldinger og planlagt vedlikehold direkte i innboksen din.
                            Vi sender en engangskode for å bekrefte e-postadressen.
                        </BodyShort>
                        {user?.navIdent && (
                            <BodyShort spacing>
                                Du er logget inn som <strong>{user.name || user.navIdent}</strong>, men må
                                likevel bekrefte e-postadressen.
                            </BodyShort>
                        )}
                        <TextField
                            label="E-postadresse"
                            value={email}
                            onChange={(e) => changeEmail(e.target.value)}
                            placeholder="din@epost.no"
                            type="email"
                            autoComplete="email"
                        />
                    </EmailStep>
                )}

                {step === "verify" && (
                    <VerifyStep>
                        <BodyShort spacing>
                            Vi har sendt en 6-sifret bekreftelseskode til <strong>{email}</strong>.
                            Oppgi koden under for å bekrefte e-postadressen din.
                        </BodyShort>
                        <TextField
                            label="Bekreftelseskode"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                            placeholder="123456"
                            maxLength={6}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                        />
                    </VerifyStep>
                )}

                {step === "preferences" && (
                    <PreferencesStep>
                        <BodyShort spacing>
                            Varsler sendes til <strong>{email}</strong>.
                        </BodyShort>
                        <Heading size="small" spacing>Velg tjenester</Heading>
                        <ServicesList>
                            {services.map((service) => (
                                <Checkbox
                                    key={service.id}
                                    checked={selectedServices.includes(service.id || "")}
                                    onChange={(e) => {
                                        if (e.target.checked) {
                                            setSelectedServices([...selectedServices, service.id || ""])
                                        } else {
                                            setSelectedServices(selectedServices.filter((id) => id !== service.id))
                                        }
                                    }}
                                >
                                    {service.name}
                                </Checkbox>
                            ))}
                        </ServicesList>

                        <Heading size="small" spacing style={{ marginTop: "1.5rem" }}>
                            Varslingskanaler
                        </Heading>
                        <ChannelsList>
                            <Checkbox
                                checked={notificationChannels.email}
                                onChange={(e) => setNotificationChannels({
                                    ...notificationChannels,
                                    email: e.target.checked
                                })}
                            >
                                E-post
                            </Checkbox>
                            <Checkbox
                                checked={notificationChannels.slack}
                                onChange={(e) => setNotificationChannels({
                                    ...notificationChannels,
                                    slack: e.target.checked
                                })}
                                disabled
                            >
                                Slack (kommer snart)
                            </Checkbox>
                            <Checkbox
                                checked={notificationChannels.teams}
                                onChange={(e) => setNotificationChannels({
                                    ...notificationChannels,
                                    teams: e.target.checked
                                })}
                                disabled
                            >
                                Microsoft Teams (kommer snart)
                            </Checkbox>
                        </ChannelsList>
                    </PreferencesStep>
                )}

                {step === "success" && (
                    <SuccessStep>
                        <Alert variant="success">
                            <Heading size="small">Abonnement lagret!</Heading>
                            <BodyShort>
                                Du vil nå motta varsler om driftsmeldinger for de valgte tjenestene på {email}.
                            </BodyShort>
                        </Alert>
                        <BodyShort style={{ marginTop: "1rem" }}>
                            Du kan administrere eller avbryte abonnementet ditt ved å følge lenken i varslene du mottar.
                        </BodyShort>
                    </SuccessStep>
                )}
            </Modal.Body>

            <Modal.Footer>
                {step === "email" && (
                    <>
                        <Button variant="secondary" onClick={handleClose}>Avbryt</Button>
                        <Button
                            onClick={handleSendOtp}
                            loading={loading}
                            disabled={sendCooldown.secondsLeft > 0}
                        >
                            Send bekreftelseskode
                            {sendCooldown.secondsLeft > 0 && waitLabel(sendCooldown.secondsLeft)}
                        </Button>
                    </>
                )}

                {step === "verify" && (
                    <>
                        <Button variant="secondary" onClick={() => { setError(""); setInfo(""); setStep("email") }}>
                            Tilbake
                        </Button>
                        <Button
                            variant="secondary"
                            onClick={handleSendOtp}
                            disabled={loading || sendCooldown.secondsLeft > 0}
                        >
                            Send ny kode
                            {sendCooldown.secondsLeft > 0 && waitLabel(sendCooldown.secondsLeft)}
                        </Button>
                        <Button
                            onClick={handleOtpVerify}
                            loading={loading}
                            disabled={verifyCooldown.secondsLeft > 0}
                        >
                            Bekreft kode
                            {verifyCooldown.secondsLeft > 0 && waitLabel(verifyCooldown.secondsLeft)}
                        </Button>
                    </>
                )}

                {step === "preferences" && (
                    <>
                        <Button variant="secondary" onClick={() => { setError(""); setInfo(""); setStep("email") }}>
                            Tilbake
                        </Button>
                        <Button variant="secondary" onClick={handleClose}>Avbryt</Button>
                        <Button
                            onClick={handleSubscriptionCreate}
                            loading={loading}
                            disabled={submitCooldown.secondsLeft > 0}
                        >
                            Lagre abonnement
                            {submitCooldown.secondsLeft > 0 && waitLabel(submitCooldown.secondsLeft)}
                        </Button>
                    </>
                )}

                {step === "success" && (
                    <Button onClick={handleClose}>Lukk</Button>
                )}
            </Modal.Footer>
        </Modal>
    )
}

const EmailStep = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1rem;
`

const VerifyStep = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1rem;
`

const PreferencesStep = styled.div`
    display: flex;
    flex-direction: column;
`

const ServicesList = styled.div`
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-height: 200px;
    overflow-y: auto;
    padding: 0.5rem;
    border: 1px solid #e6e6e6;
    border-radius: 4px;
    background: #fafafa;
`

const ChannelsList = styled.div`
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
`

const SuccessStep = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1rem;
`

export default SubscriptionModal
