import { useState } from "react"
import styled from "styled-components"
import { BodyShort, Button, Select } from "@navikt/ds-react"
import { XMarkIcon } from "@navikt/aksel-icons"
import { Area } from "../../types/types"
import { DependencyList } from "./AdminStyles"

const ComponentAreasContainer = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1rem;
`

interface ComponentAreasProps {
    allAreas: Area[]
    areas: Area[]
    onChange: (areas: Area[]) => void
}

const ComponentAreas = ({ allAreas, areas, onChange }: ComponentAreasProps) => {
    const availableAreas = allAreas.filter(
        (area) =>
            area.name === "Registre og viktige komponenter" &&
            area.contains_components === true &&
            !areas.some((linkedArea) => linkedArea.id === area.id)
    )
    const [selectedId, setSelectedId] = useState("")
    const selectedArea =
        availableAreas.find((area) => area.id === selectedId) ?? availableAreas[0]

    return (
        <ComponentAreasContainer>
            <BodyShort spacing>
                <b>Koblinger mot områder</b>
            </BodyShort>
            <Select
                label="Velg område for komponenten"
                value={selectedArea?.id ?? ""}
                onChange={(event) => setSelectedId(event.target.value)}
                disabled={availableAreas.length === 0}
            >
                {availableAreas.length > 0 ? (
                    availableAreas.map((area) => (
                        <option key={area.id} value={area.id}>
                            {area.name}
                        </option>
                    ))
                ) : (
                    <option value="">Ingen områder å legge til</option>
                )}
            </Select>
            <Button
                type="button"
                variant="secondary"
                disabled={!selectedArea}
                onClick={() => {
                    if (selectedArea) {
                        onChange([...areas, selectedArea])
                    }
                }}
            >
                Legg til område
            </Button>
            <DependencyList>
                {areas.map((area) => (
                    <li key={area.id}>
                        {area.name}
                        <Button
                            type="button"
                            variant="tertiary"
                            aria-label={"Fjern område " + area.name}
                            icon={<XMarkIcon />}
                            onClick={() =>
                                onChange(areas.filter((linkedArea) => linkedArea.id !== area.id))
                            }
                        />
                    </li>
                ))}
            </DependencyList>
        </ComponentAreasContainer>
    )
}

export default ComponentAreas
