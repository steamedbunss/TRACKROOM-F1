import raw from "../../data/f1-data.json";
import type { Circuit, Team } from "../../types/f1";

// The static season dataset (teams, circuits, seasons) shipped with the app.
export const f1Data = raw;

// Highest constructor points on the grid - used for relative bar widths, etc.
export const leaderPoints = Math.max(...f1Data.teams.map((team) => team.points), 1);

// How many circuits are on this season's calendar.
export const roundTotal = f1Data.circuits.length;

// Map a route view id to the large page heading text.
export function pageTitle(view: "track" | "teams" | "seasons" | "sim") {
  if (view === "teams") return "TEAM & CAR HUB";
  if (view === "seasons") return "SEASON ARCHIVE";
  if (view === "sim") return "SIM";
  return "TRACK HUB";
}

// Look up a team by its string id (e.g. "mclaren").
export function findTeam(teamId: string): Team | undefined {
  return f1Data.teams.find((team) => team.id === teamId);
}

// Look up a circuit by its string id (e.g. "monaco").
export function findCircuit(circuitId: string): Circuit | undefined {
  return f1Data.circuits.find((circuit) => circuit.id === circuitId);
}
