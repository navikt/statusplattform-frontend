const apiPath = "/api/requestGateway"

export const createApiRequest = (endpath: string, method: string, body? :string) =>{
    let headers = new Headers()
    headers.append("backendendpath", endpath)
    headers.append("method", method)
    body && headers.append("body", body) 

    // Autentiserte svar kan inneholde interne data og skal aldri caches i nettleseren.
    return new Request(apiPath, {
        headers: headers,
        cache: "no-store",
    })
}
