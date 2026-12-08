import { NextApiRequest, NextApiResponse } from "next";
import { forwardBackendResponse, getBackendPath, sendProxyError } from "../../../server/backendProxy";

export default async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "POST") {
        return sendProxyError(res, 405, "Method not allowed");
    }

    try {
        const response = await fetch(`${getBackendPath()}/rest/Subscription/SendOtp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: req.body?.email }),
        });
        await forwardBackendResponse(response, res);
    } catch {
        console.error("Error sending OTP");
        sendProxyError(res, 502, "Kunne ikke sende kode");
    }
};
