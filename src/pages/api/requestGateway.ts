import { NextApiRequest, NextApiResponse } from "next";
import { resolveBackendAuthorization } from "./utils/authHelper";
import { forwardBackendResponse, getBackendPath, sendProxyError } from "../../server/backendProxy";

export default async (req: NextApiRequest, res: NextApiResponse) => {
    const backendEndpath = req.headers.backendendpath;
    if (typeof backendEndpath !== "string" || !backendEndpath.startsWith("/rest/")) {
        return sendProxyError(res, 400, "Ugyldig backend-sti");
    }

    const auth = await resolveBackendAuthorization(req.headers.authorization);
    if (auth.ok === false) {
        // Ugyldig/utløpt innlogging: svar 401 i stedet for å falle tilbake til anonyme data.
        return sendProxyError(res, 401, "Innloggingen er ugyldig eller utløpt");
    }

    const method = req.headers.method ? String(req.headers.method) : "GET";
    const body = typeof req.headers.body === "string" ? req.headers.body : undefined;

    try {
        const response = await fetch(`${getBackendPath()}${backendEndpath}`, {
            headers: { ...auth.headers, "Content-Type": "application/json" },
            method,
            body: method === "GET" || method === "HEAD" ? undefined : body,
        });
        await forwardBackendResponse(response, res);
    } catch (error) {
        console.error("Error fetching from backend:", error instanceof Error ? error.message : error);
        sendProxyError(res, 502, "Kunne ikke hente data fra backend");
    }
};
