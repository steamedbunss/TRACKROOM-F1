# Trackroom

Trackroom is an interactive Formula One fan intelligence hub. Explore the current calendar and circuit telemetry, browse teams and cars, replay race data, and review complete championship standings from 1950 onward.

## Live site

[View Trackroom](https://trackroomf1.netlify.app/)

## Features

- Interactive circuit maps and race context
- Team and car profiles with driver and chassis information
- OpenF1 lap, fastest-lap, and race-replay data for supported modern seasons
- Complete F1DB driver standings for every archived season
- Fixed-height Archive standings with sticky headings and internal scrolling
- Team-colored driver, constructor, and points text
- Local static data for fast production loading

## Technology

- React 19
- Vite 7
- TypeScript
- Tailwind CSS 4
- Framer Motion and GSAP
- React Router
- Three.js
- F1DB, OpenF1, and Wikipedia data ingested into local files

## Requirements

- Node.js 20.19 or newer, or Node.js 22.12 or newer
- npm

## Local development

Install the dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Create and inspect a production build:

```bash
npm run build
npm run preview
```

Run the code-quality checks:

```bash
npm run lint
npx tsc --noEmit
```

## Routes

| Path | View | Description |
| --- | --- | --- |
| `/` | Track Hub | Calendar, circuit map, race context, telemetry, and replay controls |
| `/teams` | Teams & Cars | Full-viewport team views, driver cards, and chassis information |
| `/seasons` | Archive | Completed F1 seasons with champions and full scrollable driver standings |
| `/sim` | Flying Lap | Keyboard-controlled lap simulation with circuit and ghost-driver selection |

## Deploying to Netlify

The recommended workflow is to push the project to GitHub and connect that repository to Netlify. Netlify will then create a new deployment whenever changes are pushed to the connected branch.

### 1. Commit the project

Review the changed files before committing:

```bash
git status
git add .
git status
git commit -m "Prepare Trackroom for Netlify"
```

Do not commit `node_modules`, `dist`, `.cache`, environment files, or local log files.

### 2. Push to GitHub

Create an empty GitHub repository, add it as a remote, and push the main branch:

```bash
git remote add github https://github.com/steamedbunss/TRACKROOM-F1.git
git push -u github main
```

Trackroom is hosted at [steamedbunss/TRACKROOM-F1](https://github.com/steamedbunss/TRACKROOM-F1). If the repository already uses GitHub as `origin`, push with `git push -u origin main` instead.

### 3. Import the repository into Netlify

1. In Netlify, select **Add new project**.
2. Select **Import an existing project**.
3. Choose GitHub and authorize access to the repository.
4. Select the Trackroom repository.
5. Confirm the detected build settings.
6. Select **Deploy**.

The repository includes `netlify.toml`, which provides the production settings:

```toml
[build]
  command = "npm run build"
  publish = "dist"
```

The configuration also proxies `/api/openf1/*` to OpenF1 and rewrites client-side routes to `/index.html`. This prevents direct visits or browser refreshes on `/teams`, `/seasons`, and `/sim` from returning a 404.

No environment variables or API keys are required for the current build.

## Data sources

Season, constructor, driver, and calendar data come from [F1DB](https://github.com/f1db/f1db) under CC BY 4.0. Circuit layouts come from [f1-circuits-svg](https://github.com/julesr0y/f1-circuits-svg). OpenF1 supplies supported modern lap, fastest-lap, race-replay, and headshot data. Wikipedia supplies locally cached driver and car summaries.

The browser loads the generated files shipped with the application. It does not need to regenerate the archive during a normal Netlify build.

### Data ingestion commands

```bash
npm run ingest              # F1DB, OpenF1 headshots, and Wikipedia content
npm run ingest:f1db         # Teams, circuits, full archive standings, and circuit SVGs
npm run ingest:headshots    # OpenF1 driver portraits in public/drivers/
npm run ingest:wiki         # Wikipedia car summaries
npm run ingest:wiki:drivers # Wikipedia driver summaries
npm run ingest:wiki:all     # Wikipedia car and driver summaries
npm run ingest:laps         # OpenF1 race-lap packs in public/data/laps/
npm run ingest:fastest      # OpenF1 fastest-lap packs in public/data/fastest/
```

Year-specific OpenF1 helpers are also available:

```bash
npm run ingest:laps:2025
npm run ingest:fastest:2024
```

The ingestion scripts cache downloaded data and pace OpenF1 requests. Do not run the ingestion commands as part of the Netlify build. Commit the generated files after intentionally refreshing the datasets.

### Generated outputs

- F1DB application data: `src/data/f1-data.json`
- Circuit SVGs: `public/circuits/`
- OpenF1 headshots: `public/drivers/`
- Wikipedia car images: `public/cars/`
- OpenF1 lap packs: `public/data/laps/`
- OpenF1 fastest-lap packs: `public/data/fastest/`

## Notes

- Team customization settings are stored in the browser's `localStorage`.
- OpenF1 coverage is used for supported modern telemetry and session data.
- Full championship history in Archive comes from F1DB, not OpenF1.
- The Archive currently contains 76 completed seasons and 1,658 driver standings rows.
