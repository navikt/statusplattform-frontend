import { NextApiRequest, NextApiResponse } from "next";
import { fetchBackend } from "../../server/backendProxy";

export default async (req: NextApiRequest, res: NextApiResponse) => {

    const resp = await fetchBackend(req, "/rest/teams")
    await resp.json()
        .then(body => {
            if (body) {
                // Convert Map<UUID, String> to array of {id, name} objects
                const teamsArray = Object.entries(body).map(([id, name]) => ({
                    id,
                    name
                }))
                res.status(200).json(teamsArray)
            }
            else {
                res.send("Cant connect with team katalog api")
            }

        })
        .catch(e => {
            // console.log(e)
            res.status(resp.status).send(e)
        })
};

