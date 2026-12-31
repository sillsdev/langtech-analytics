import type { Metadata } from "next";
import { database } from "@/database/database";
import { metricDetails, monthlyAverage, quarterMetrics } from "@/figures/figures";
import { requirePerson } from "@/people/sign-in";
import api from "../../../openapi.json";
import { Header } from "../header";

export const metadata: Metadata = { title: "Metric definitions" };

const sent = api.components.schemas.Metrics.properties;

export default async function MetricDefinitionsPage() {
  const { name, roles } = await requirePerson(database());

  return (
    <>
      <Header signedIn={{ name, roles, current: "Metric definitions" }} />
      <main>
        <div>
          <h1>Metric definitions</h1>
          <p className="quiet">Every figure is a whole number, for one product in one period.</p>
        </div>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col" className="explanation">
                  What it counts
                </th>
                <th scope="col">About</th>
                <th scope="col">Months add up</th>
                <th scope="col">Name in the API</th>
              </tr>
            </thead>
            <tbody>
              {quarterMetrics.map((metric) => {
                const { name, about, addsUp } = metricDetails[metric];
                const isSent = metric !== monthlyAverage;
                return (
                  <tr key={metric}>
                    <th scope="row">{name}</th>
                    <td>
                      {isSent
                        ? sent[metric].description
                        : "The average of active users in the three months of a quarter, rounded to a whole number. We work it out, so products don’t send it."}
                    </td>
                    <td className="short">{about}</td>
                    <td className="short">{isSent ? (addsUp ? "Yes" : "No") : "–"}</td>
                    <td className="short">{isSent ? <code>{metric}</code> : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          When months don’t add up, the product has to send a figure for the quarter as well.
          Someone who is active in three months is still one user in the quarter.
        </p>
      </main>
    </>
  );
}
