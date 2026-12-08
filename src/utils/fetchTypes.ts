import { EndPathServiceTypes } from "./apiHelper";
import { createApiRequest } from "./createApiRequest";


import { toApiError } from "./apiError"

let path: string = EndPathServiceTypes();

export const fetchTypes = async (): Promise<string[]> => {
    let response;

    let request = createApiRequest(path, "GET")
    response = await fetch(request)

    if (response.ok) {
        return response.json()
    }
    throw await toApiError(response)
}