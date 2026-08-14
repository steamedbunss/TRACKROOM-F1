import { f1Data } from "../lib/api/f1Data";
import type { RosterDriver, Team } from "../types/f1";
import type { RaceLapDriver } from "../lib/openf1/raceLaps";
import { normalizePerson } from "./person";

// Match an OpenF1 / race-lap driver back to our static roster + team.
// Try exact name first, then acronym, then car number.
export function matchRosterToRaceDriver(raceDriver: RaceLapDriver): { driver: RosterDriver; team: Team } | null {
  const target = normalizePerson(raceDriver.fullName);
  const acronym = String(raceDriver.acronym || "").toUpperCase();

  // Pass 1: normalized full name equality.
  for (const team of f1Data.teams) {
    for (const driver of team.drivers) {
      if (normalizePerson(driver.name) === target) return { driver, team };
    }
  }

  // Pass 2: three-letter acronym / short code.
  for (const team of f1Data.teams) {
    for (const driver of team.drivers) {
      if (String(driver.short || "").toUpperCase() === acronym) return { driver, team };
    }
  }

  // Pass 3: car number as a last resort.
  for (const team of f1Data.teams) {
    for (const driver of team.drivers) {
      if (driver.number === raceDriver.driverNumber) return { driver, team };
    }
  }

  return null;
}

// Look up a roster driver (and their team) by the driver's string id.
export function rosterDriverMeta(driverId: string): { driver: RosterDriver; team: Team } | null {
  for (const team of f1Data.teams) {
    const driver = team.drivers.find((item) => item.id === driverId);
    if (driver) return { driver, team };
  }

  return null;
}
