import { OpsMessageI } from "../types/opsMessage";
import { EndPathOps, EndPathSpecificOps } from "./apiHelper";
import { createApiRequest } from "./createApiRequest";

import { toApiError } from "./apiError"

export const postOpsMessage = async (opsMessage: OpsMessageI): Promise<Object> => {
    let response
    let endPath = EndPathOps()

    let body = JSON.stringify({
        internalHeader: opsMessage.internalHeader,
        internalMessage: opsMessage.internalMessage,
        externalHeader: opsMessage.externalHeader,
        externalMessage: opsMessage.externalMessage,
        onlyShowForNavEmployees: opsMessage.onlyShowForNavEmployees,
        severity: opsMessage.severity,
        status: opsMessage.status,
        isActive: opsMessage.isActive,
        affectedServices: opsMessage.affectedServices,
        startTime: opsMessage.startTime,
        endTime: opsMessage.endTime,
    })

    let request = createApiRequest(endPath, "POST", body)
    response = await fetch(request)

    if (response.ok) {
        return response.json()
    }
    throw await toApiError(response)
}


export const fetchOpsMessages = async (): Promise<OpsMessageI[]> => {
    let response;
    let endPath = EndPathOps()

    let request = createApiRequest(endPath, "GET")
    response = await fetch(request)


    if (response.ok) {
        return response.json()
    }
    throw await toApiError(response)
}

export const fetchSpecificOpsMessage = async (id: string): Promise<OpsMessageI> => {
    let response;
    let endPath = EndPathSpecificOps(id);

    let request = createApiRequest(endPath, "GET")
    response = await fetch(request)


    if (response.ok) {
        return response.json()
    }
    throw await toApiError(response)
}

export const deleteOpsMessage = async (id: string): Promise<OpsMessageI> => {
    let response;
    let endPath = EndPathSpecificOps(id);

    let request = createApiRequest(endPath, "DELETE")
    response = await fetch(request)


    if (response.ok) {
        return response
    }
    throw await toApiError(response)
}

export const updateSpecificOpsMessage = async (opsMessage: OpsMessageI): Promise<OpsMessageI> => {
    let response;
    let endPath = EndPathSpecificOps(opsMessage.id);

    let body = JSON.stringify({
        id: opsMessage.id,
        internalHeader: opsMessage.internalHeader,
        internalMessage: opsMessage.internalMessage,
        externalHeader: opsMessage.externalHeader,
        externalMessage: opsMessage.externalMessage,
        onlyShowForNavEmployees: opsMessage.onlyShowForNavEmployees,
        isActive: opsMessage.isActive,
        affectedServices: opsMessage.affectedServices,
        startTime: opsMessage.startTime,
        endTime: opsMessage.endTime,
        severity: opsMessage.severity,
        status: opsMessage.status
    })

    console.log('🔧 Updating ops message:', {
        id: opsMessage.id,
        status: opsMessage.status,
        severity: opsMessage.severity,
        body: JSON.parse(body)
    });

    let request = createApiRequest(endPath, "PUT", body)
    response = await fetch(request)


    if (response.ok) {
        return response.json()
    }
    throw await toApiError(response)
}