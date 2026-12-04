import { useState } from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import ComponentAreas from "../components/Admin/ComponentAreas"
import TableKomponent from "../components/Admin/TableKomponent"
import TableOmraade from "../components/Admin/TableOmraade"
import NewArea from "../pages/admin/nyttomraade"
import NewComponent, { getServerSideProps } from "../pages/admin/nykomponent"
import { Area, Component, Service } from "../types/types"
import { fetchAreas, fetchAreasContainingService, fetchSubAreas, postAdminArea, updateArea } from "../utils/areasAPI"
import { fetchComponents, postComponent, updateComponent } from "../utils/componentsAPI"
import { fetchServices } from "../utils/servicesAPI"
import { fetchAllTeams } from "../utils/teamKatalogAPI"

jest.mock("next/router", () => ({ push: jest.fn() }))
jest.mock("jose", () => ({ jwtVerify: jest.fn(), createRemoteJWKSet: jest.fn() }))
jest.mock("date-fns/locale", () => jest.requireActual("../../node_modules/date-fns/locale.cjs"))
jest.mock("date-fns", () => jest.requireActual("../../node_modules/date-fns/index.cjs"))
jest.mock("date-fns/locale/en-US", () => jest.requireActual("../../node_modules/date-fns/locale/en-US.cjs"))
jest.mock("next/head", () => ({ children }) => children)
jest.mock("../pages", () => ({ backendPath: "http://backend" }))
jest.mock("../pages/admin", () => jest.requireActual("../components/Admin/AdminStyles"))
jest.mock("../components/Layout", () => function MockLayout({ children }) {
    return <div>{children}</div>
})
jest.mock("../utils/areasAPI")
jest.mock("../utils/componentsAPI")
jest.mock("../utils/servicesAPI")
jest.mock("../utils/teamKatalogAPI")
jest.mock("react-toastify", () => ({
    ToastContainer: () => null,
    toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() },
}))

const eligibleArea: Area = {
    id: "eligible",
    name: "Registre og viktige komponenter",
    description: "",
    services: [],
    components: [],
    subAreas: [],
    contains_components: true,
}
const legacyArea: Area = {
    ...eligibleArea,
    id: "legacy",
    name: "Tidligere område",
    contains_components: false,
}
const component: Component = {
    id: "component",
    name: "Komponent",
    type: "KOMPONENT",
    componentDependencies: [],
    servicesDependentOnThisComponent: [],
    monitorlink: "",
    pollingUrl: "",
}
const service: Service = {
    id: "service",
    name: "Tjeneste",
    type: "TJENESTE",
    areasContainingThisService: [],
    statusNotFromTeam: false,
}

beforeEach(() => {
    jest.clearAllMocks()
    ;(fetchAreas as jest.Mock).mockResolvedValue([eligibleArea])
    ;(fetchSubAreas as jest.Mock).mockResolvedValue([])
    ;(fetchAreasContainingService as jest.Mock).mockResolvedValue([legacyArea])
    ;(fetchComponents as jest.Mock).mockResolvedValue([component])
    ;(fetchServices as jest.Mock).mockResolvedValue([service])
    ;(fetchAllTeams as jest.Mock).mockResolvedValue([{ id: "team", name: "Team" }])
    ;(postComponent as jest.Mock).mockResolvedValue(component)
    ;(updateComponent as jest.Mock).mockResolvedValue(undefined)
    ;(postAdminArea as jest.Mock).mockResolvedValue({})
    ;(updateArea as jest.Mock).mockResolvedValue(undefined)
})

test("offers only the named enabled area, preserves legacy links and prevents duplicates", () => {
    const allAreas = [
        eligibleArea,
        legacyArea,
        { ...eligibleArea, id: "disabled", contains_components: false },
        { ...eligibleArea, id: "other", name: "Annet aktivert område" },
    ]
    const Form = () => {
        const [areas, setAreas] = useState([legacyArea])
        return <ComponentAreas allAreas={allAreas} areas={areas} onChange={setAreas} />
    }
    render(<Form />)
    expect(screen.getAllByRole("option")).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Fjern område Tidligere område" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Legg til område" }))
    expect(screen.getByRole("button", { name: "Legg til område" })).toBeDisabled()
    fireEvent.click(screen.getByRole("button", { name: "Fjern område Registre og viktige komponenter" }))
    expect(screen.getByRole("button", { name: "Legg til område" })).toBeEnabled()
    fireEvent.click(screen.getByRole("button", { name: "Fjern område Tidligere område" }))
    expect(screen.queryByRole("button", { name: "Fjern område Tidligere område" })).not.toBeInTheDocument()
})

test("creates an area with the checkbox preserved through service add/remove", async () => {
    render(<NewArea allServicesProps={[service]} />)
    fireEvent.click(await screen.findByRole("checkbox", { name: "Området kan inneholde komponenter" }))
    fireEvent.click(screen.getByRole("button", { name: "Legg til" }))
    fireEvent.click(screen.getByRole("button", { name: /Tjeneste.*Slett/ }))
    fireEvent.change(screen.getByLabelText("Navn på område"), { target: { value: "Nytt område" } })
    fireEvent.change(screen.getByLabelText("Beskrivelse"), { target: { value: "Beskrivelse" } })
    fireEvent.click(screen.getByRole("button", { name: "Lagre" }))
    await waitFor(() => expect(postAdminArea).toHaveBeenCalledWith(
        expect.objectContaining({ contains_components: true, services: [] })
    ))
})

test("edits the existing area checkbox", async () => {
    render(<TableOmraade />)
    fireEvent.click(await screen.findByText("Rediger"))
    const checkbox = await screen.findByRole("checkbox", { name: "Området kan inneholde komponenter" })
    expect(checkbox).toBeChecked()
    fireEvent.click(checkbox)
    fireEvent.click(screen.getByRole("button", { name: "Lagre" }))
    await waitFor(() => expect(updateArea).toHaveBeenCalledWith(
        expect.objectContaining({ contains_components: false })
    ))
})

test("loads areas through new component server props", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ json: async () => [eligibleArea] })
    global.fetch = fetchMock
    process.env.NEXT_PUBLIC_BACKENDPATH = "http://backend"
    const result = await getServerSideProps({ req: { headers: {} } })
    expect(fetchMock).toHaveBeenCalledWith("http://backend/rest/Areas", expect.objectContaining({ headers: {} }))
    expect(result.props.allAreasProps).toEqual([eligibleArea])
})

test("creates a component retaining its area through dependency and team edits", async () => {
    render(<NewComponent allComponentsProps={[component]} allServicesProps={[service]} allAreasProps={[eligibleArea]} />)
    fireEvent.click(await screen.findByRole("button", { name: "Legg til område" }))
    const addButtons = screen.getAllByRole("button", { name: "Legg til" })
    fireEvent.click(addButtons[0])
    fireEvent.click(addButtons[1])
    fireEvent.change(screen.getByLabelText("Navn på komponent*"), { target: { value: "Ny komponent" } })
    fireEvent.change(screen.getByLabelText("Velg team"), { target: { value: "team" } })
    fireEvent.click(screen.getByRole("button", { name: "Lagre" }))
    await waitFor(() => expect(postComponent).toHaveBeenCalledWith(expect.objectContaining({
        areasContainingThisService: [eligibleArea],
        componentDependencies: [component],
        servicesDependentOnThisComponent: [service],
        team: "team",
    })))
})

test("hydrates existing component links and retains them when team and name change", async () => {
    render(<TableKomponent />)
    fireEvent.click(await screen.findByText("Rediger"))
    await screen.findByRole("button", { name: "Fjern område Tidligere område" })
    expect(fetchAreasContainingService).toHaveBeenCalledWith("component")
    fireEvent.click(screen.getByRole("button", { name: "Legg til område" }))
    fireEvent.change(screen.getByLabelText("Navn"), { target: { value: "Oppdatert" } })
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "team" } })
    fireEvent.click(screen.getByRole("button", { name: "Lagre" }))
    await waitFor(() => expect(updateComponent).toHaveBeenCalledWith(expect.objectContaining({
        name: "Oppdatert",
        team: "team",
        areasContainingThisService: [legacyArea, eligibleArea],
    })))
})

test("blocks component save if existing links cannot be loaded", async () => {
    ;(fetchAreasContainingService as jest.Mock).mockRejectedValue(new Error("Unavailable"))
    render(<TableKomponent />)
    fireEvent.click(await screen.findByText("Rediger"))
    expect(await screen.findByRole("button", { name: "Lagre" })).toBeDisabled()
    fireEvent.click(screen.getByRole("button", { name: "Lagre" }))
    expect(updateComponent).not.toHaveBeenCalled()
})
