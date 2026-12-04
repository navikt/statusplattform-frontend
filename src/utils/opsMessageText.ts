import { OpsMessageI } from "../types/opsMessage"

// Anonyme svar fra backend inneholder ikke interne tekstfelt; fall tilbake til eksterne.
export const getOpsMessageHeader = (opsMessage: Pick<OpsMessageI, "internalHeader" | "externalHeader">): string =>
    opsMessage.internalHeader || opsMessage.externalHeader || ""

export const getOpsMessageBody = (opsMessage: Pick<OpsMessageI, "internalMessage" | "externalMessage">): string =>
    opsMessage.internalMessage || opsMessage.externalMessage || ""
