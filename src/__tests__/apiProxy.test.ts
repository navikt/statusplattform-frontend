/** @jest-environment node */
const createRes = () => {
    const res: any = { headers: {}, statusCode: 0, body: undefined, ended: false }
    res.setHeader = (k: string, v: string) => { res.headers[k.toLowerCase()] = v; return res }
    res.status = (code: number) => { res.statusCode = code; return res }
    res.json = (body: unknown) => { res.body = body; return res }
    res.send = (body: unknown) => { res.body = body; return res }
    res.end = () => { res.ended = true; return res }
    return res
}

const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } })

beforeEach(() => {
    jest.resetModules()
    process.env.NEXT_PUBLIC_BACKENDPATH = "http://backend"
    process.env.ENV = "dev"
})

describe("resolveBackendAuthorization", () => {
    test("exchanges the user token and sends it as a Bearer token", async () => {
        jest.doMock("jose", () => ({ jwtVerify: jest.fn().mockResolvedValue({}), createRemoteJWKSet: jest.fn() }))
        process.env.AZURE_OPENID_CONFIG_JWKS_URI = "https://jwks.example"
        global.fetch = jest.fn().mockResolvedValue(jsonResponse({ access_token: "obo-token", token_type: "Bearer" }))
        const { resolveBackendAuthorization } = require("../pages/api/utils/authHelper")

        const result = await resolveBackendAuthorization("Bearer user-token")

        expect(result).toEqual({ ok: true, authenticated: true, headers: { Authorization: "Bearer obo-token" } })
        const body = new URLSearchParams((global.fetch as jest.Mock).mock.calls[0][1].body)
        expect(body.get("scope")).toBe("api://dev-gcp.navdig.portalserver/.default")
        expect(body.get("assertion")).toBe("user-token")
    })

    test("rejects invalid user tokens and anonymous requests get no auth header", async () => {
        jest.doMock("jose", () => ({ jwtVerify: jest.fn().mockRejectedValue(new Error("bad")), createRemoteJWKSet: jest.fn() }))
        process.env.AZURE_OPENID_CONFIG_JWKS_URI = "https://jwks.example"
        global.fetch = jest.fn()
        const { resolveBackendAuthorization } = require("../pages/api/utils/authHelper")

        expect(await resolveBackendAuthorization("Bearer expired")).toEqual({ ok: false })
        expect(await resolveBackendAuthorization(undefined)).toEqual({ ok: true, headers: {}, authenticated: false })
        expect(global.fetch).not.toHaveBeenCalled()
    })
})

describe("requestGateway", () => {
    const mockAuth = (result: unknown) =>
        jest.doMock("../pages/api/utils/authHelper", () => ({ resolveBackendAuthorization: jest.fn().mockResolvedValue(result) }))

    test("forwards auth headers on GET and never caches", async () => {
        mockAuth({ ok: true, authenticated: true, headers: { Authorization: "Bearer obo" } })
        global.fetch = jest.fn().mockResolvedValue(jsonResponse([{ id: "1" }]))
        const gateway = require("../pages/api/requestGateway").default
        const res = createRes()

        await gateway({ headers: { backendendpath: "/rest/OpsMessage", authorization: "Bearer user" } }, res)

        const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
        expect(url).toBe("http://backend/rest/OpsMessage")
        expect(init.method).toBe("GET")
        expect(init.headers.Authorization).toBe("Bearer obo")
        expect(init.body).toBeUndefined()
        expect(res.statusCode).toBe(200)
        expect(res.headers["cache-control"]).toBe("no-store")
    })

    test("uses the internal BACKEND_URL when set", async () => {
        process.env.BACKEND_URL = "http://portalserver"
        mockAuth({ ok: true, authenticated: false, headers: {} })
        global.fetch = jest.fn().mockResolvedValue(jsonResponse([]))
        const gateway = require("../pages/api/requestGateway").default

        await gateway({ headers: { backendendpath: "/rest/Areas" } }, createRes())
        delete process.env.BACKEND_URL

        expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe("http://portalserver/rest/Areas")
    })

    test("responds 401 without calling backend when login is invalid", async () => {
        mockAuth({ ok: false })
        global.fetch = jest.fn()
        const gateway = require("../pages/api/requestGateway").default
        const res = createRes()

        await gateway({ headers: { backendendpath: "/rest/OpsMessage", authorization: "Bearer x" } }, res)

        expect(res.statusCode).toBe(401)
        expect(res.body.status).toBe(401)
        expect(global.fetch).not.toHaveBeenCalled()
    })

    test("passes error body and Retry-After through unchanged", async () => {
        mockAuth({ ok: true, authenticated: false, headers: {} })
        const error = { status: 429, message: "m", requestId: "r" }
        global.fetch = jest.fn().mockResolvedValue(jsonResponse(error, 429, { "Retry-After": "42" }))
        const gateway = require("../pages/api/requestGateway").default
        const res = createRes()

        await gateway({ headers: { backendendpath: "/rest/Services" } }, res)

        expect(res.statusCode).toBe(429)
        expect(res.body).toEqual(error)
        expect(res.headers["retry-after"]).toBe("42")
    })

    test("rejects paths outside /rest/", async () => {
        mockAuth({ ok: true, authenticated: false, headers: {} })
        global.fetch = jest.fn()
        const gateway = require("../pages/api/requestGateway").default
        const res = createRes()

        await gateway({ headers: { backendendpath: "http://evil" } }, res)

        expect(res.statusCode).toBe(400)
        expect(global.fetch).not.toHaveBeenCalled()
    })
})

describe("subscription proxies", () => {
    test("POST only forwards email, serviceIds and verificationToken", async () => {
        global.fetch = jest.fn().mockResolvedValue(jsonResponse({}, 200))
        const handler = require("../pages/api/subscriptions").default
        const res = createRes()

        await handler({
            method: "POST",
            query: {},
            body: { email: "a@b.no", serviceIds: ["s1"], verificationToken: "v-1", isInternal: true },
        }, res)

        const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
        expect(url).toBe("http://backend/rest/Subscription")
        expect(JSON.parse(init.body)).toEqual({ email: "a@b.no", serviceIds: ["s1"], verificationToken: "v-1" })
    })

    test("GET/PUT with unsubscribeToken encode the token", async () => {
        global.fetch = jest.fn().mockResolvedValue(jsonResponse({}, 200))
        const handler = require("../pages/api/subscriptions").default

        await handler({ method: "PUT", query: { token: "../Service" }, body: { serviceIds: ["s1"], email: "x" } }, createRes())

        const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
        expect(url).toBe("http://backend/rest/Subscription/..%2FService")
        expect(JSON.parse(init.body)).toEqual({ serviceIds: ["s1"] })
    })

    test("send-otp forwards Retry-After on 429", async () => {
        global.fetch = jest.fn().mockResolvedValue(jsonResponse({ status: 429 }, 429, { "Retry-After": "900" }))
        const handler = require("../pages/api/subscriptions/send-otp").default
        const res = createRes()

        await handler({ method: "POST", body: { email: "a@b.no" } }, res)

        expect(res.statusCode).toBe(429)
        expect(res.headers["retry-after"]).toBe("900")
    })

    test("verify-otp keeps leading zeros and rejects numeric codes", async () => {
        global.fetch = jest.fn().mockResolvedValue(jsonResponse({ verified: true, verificationToken: "t" }))
        const handler = require("../pages/api/subscriptions/verify-otp").default

        await handler({ method: "POST", body: { email: "a@b.no", code: "012345" } }, createRes())
        expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toEqual({ email: "a@b.no", code: "012345" })

        const res = createRes()
        await handler({ method: "POST", body: { email: "a@b.no", code: 12345 } }, res)
        expect(res.statusCode).toBe(400)
        expect(global.fetch).toHaveBeenCalledTimes(1)
    })
})
