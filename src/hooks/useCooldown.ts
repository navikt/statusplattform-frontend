import { useCallback, useEffect, useState } from "react"

/**
 * Nedtelling for Retry-After. secondsLeft er 0 når handlingen er tillatt igjen.
 */
export const useCooldown = () => {
    const [until, setUntil] = useState<number | null>(null)
    const [now, setNow] = useState(() => Date.now())

    useEffect(() => {
        if (until === null) return
        const interval = setInterval(() => {
            const current = Date.now()
            setNow(current)
            if (current >= until) {
                setUntil(null)
            }
        }, 1000)
        return () => clearInterval(interval)
    }, [until])

    const start = useCallback((seconds: number) => {
        const current = Date.now()
        setNow(current)
        setUntil(current + seconds * 1000)
    }, [])

    const reset = useCallback(() => setUntil(null), [])

    const secondsLeft =
        until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000))

    return { secondsLeft, start, reset }
}
