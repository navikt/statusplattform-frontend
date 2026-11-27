import { createApiRequest } from "../utils/createApiRequest"
import { Area, Component } from "../types/types"

jest.mock("../utils/createApiRequest", () => ({
    createApiRequest: jest.fn(() => ({})),
}))

global.Headers = class {
    append() {}
} as any

const { postAdminArea, updateArea } = require("../utils/areasAPI")
const { postComponent, updateComponent } = require("../utils/componentsAPI")

const area: Area = {
    id: "area",
    name: "Registre og viktige komponenter",
    description: "",
    services: [],
    components: [],
    contains_components: true,
}
const component: Component = {
    id: "component",
    name: "Komponent",
    type: "KOMPONENT",
    componentDependencies: [],
    areasContainingThisService: [area],
}

beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
})

test.each([postAdminArea, updateArea])("sends the area checkbox in the API payload", async (save) => {
    await save(area)
    expect(JSON.parse((createApiRequest as jest.Mock).mock.calls[0][2]))
        .toEqual(expect.objectContaining({ contains_components: true }))
    await save({ ...area, contains_components: false })
    expect(JSON.parse((createApiRequest as jest.Mock).mock.calls[1][2]))
        .toEqual(expect.objectContaining({ contains_components: false }))
})

test.each([postComponent, updateComponent])("sends component areas as Area objects, including removals", async (save) => {
    await save(component)
    expect(JSON.parse((createApiRequest as jest.Mock).mock.calls[0][2]))
        .toEqual(expect.objectContaining({ areasContainingThisService: [area] }))
    await save({ ...component, areasContainingThisService: [] })
    expect(JSON.parse((createApiRequest as jest.Mock).mock.calls[1][2]))
        .toEqual(expect.objectContaining({ areasContainingThisService: [] }))
})
