import { NextApiRequest, NextApiResponse } from "next";
import { forwardBackendResponse, getBackendPath, sendProxyError } from "../../../server/backendProxy";

const subscriptionUrl = (token: string) =>
    `${getBackendPath()}/rest/Subscription/${encodeURIComponent(token)}`;

export default async (req: NextApiRequest, res: NextApiResponse) => {
    try {
        if (req.method === "POST") {
            const { email, serviceIds, verificationToken } = req.body ?? {};
            const response = await fetch(`${getBackendPath()}/rest/Subscription`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, serviceIds, verificationToken }),
            });
            return await forwardBackendResponse(response, res);
        }

        const { token } = req.query;
        if (req.method === "GET" || req.method === "PUT") {
            if (typeof token !== "string" || !token) {
                return sendProxyError(res, 400, "Token required");
            }
        }

        if (req.method === "GET") {
            const response = await fetch(subscriptionUrl(token as string), {
                method: "GET",
                headers: { "Content-Type": "application/json" },
            });
            return await forwardBackendResponse(response, res);
        }

        if (req.method === "PUT") {
            const response = await fetch(subscriptionUrl(token as string), {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ serviceIds: req.body?.serviceIds }),
            });
            return await forwardBackendResponse(response, res);
        }

        sendProxyError(res, 405, "Method not allowed");
    } catch {
        console.error("Error handling subscription request");
        sendProxyError(res, 502, "Kunne ikke håndtere abonnementet");
    }
};
