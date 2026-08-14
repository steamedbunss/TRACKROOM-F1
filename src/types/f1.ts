import type data from "../data/f1-data.json";

// Which top-level hub page is showing.
export type View = "track" | "teams" | "seasons" | "sim";

// One constructor entry from the static f1-data.json file.
export type Team = (typeof data.teams)[number];

// One circuit / grand-prix weekend from the static data.
export type Circuit = (typeof data.circuits)[number];

// One driver nested under a team in the roster.
export type RosterDriver = Team["drivers"][number];

// One historical season summary from the static data.
export type Season = (typeof data.seasons)[number];
