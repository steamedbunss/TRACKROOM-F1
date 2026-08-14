// Normalize a person name for fuzzy matching:
// lowercase, strip accents, collapse non-alphanumerics to spaces.
export function normalizePerson(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Short track-map label: last name only, uppercased.
export function driverTrackLabel(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  return (parts[parts.length - 1] || fullName).toUpperCase();
}
