import { NextApiRequest, NextApiResponse } from "next";
import { forwardBackendResponse, getBackendPath, sendProxyError } from "../../../server/backendProxy";

export default async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "POST") {
        return sendProxyError(res, 405, "Method not allowed");
    }

    const { email, code } = req.body ?? {};
    // Koden må være en streng på seks sifre slik at innledende nuller bevares.
    if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        return sendProxyError(res, 400, "Koden må bestå av seks sifre");
    }

    try {
        const response = await fetch(`${getBackendPath()}/rest/Subscription/VerifyOtp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, code }),
        });
        // Svaret inneholder verificationToken; det logges ikke.
        await forwardBackendResponse(response, res);
    } catch {
        console.error("Error verifying OTP");
        sendProxyError(res, 502, "Kunne ikke verifisere kode");
    }
};
