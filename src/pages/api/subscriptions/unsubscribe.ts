import { NextApiRequest, NextApiResponse } from "next";
import { forwardBackendResponse, getBackendPath, sendProxyError } from "../../../server/backendProxy";

export default async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "GET") {
        return sendProxyError(res, 405, "Method not allowed");
    }

    const { token } = req.query;
    if (typeof token !== "string" || !token) {
        return sendProxyError(res, 400, "Token required");
    }

    try {
        const response = await fetch(
            `${getBackendPath()}/rest/Subscription/Unsubscribe/${encodeURIComponent(token)}`,
            { method: "GET", headers: { "Content-Type": "application/json" } }
        );
        await forwardBackendResponse(response, res);
    } catch {
        console.error("Error unsubscribing");
        sendProxyError(res, 502, "Kunne ikke avslutte abonnementet");
    }
};
