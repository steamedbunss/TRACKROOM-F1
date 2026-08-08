"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import data from "./data/f1-data.json";

type View = "track" | "teams" | "seasons";
type Team = (typeof data.teams)[number];
type Circuit = (typeof data.circuits)[number];

const markerPositions = [
  { x: 150, y: 318 },
  { x: 238, y: 140 },
  { x: 360, y: 114 },
  { x: 505, y: 156 },
  { x: 662, y: 222 },
  { x: 690, y: 382 },
  { x: 556, y: 454 },
  { x: 406, y: 430 },
  { x: 270, y: 476 },
  { x: 134, y: 436 },
  { x: 92, y: 255 }
];

const trackPaths: Record<string, string> = {
  albert: "M125 355 C77 302 92 188 183 143 C283 93 421 92 533 124 C647 156 736 220 698 318 C673 382 580 401 510 364 C426 319 370 264 278 271 C205 277 179 391 125 355Z",
  shanghai: "M120 380 C89 301 126 218 215 192 C301 167 334 104 426 129 C526 155 502 238 583 257 C670 278 716 381 632 424 C551 464 472 396 405 365 C333 331 272 409 192 421 C153 426 130 405 120 380Z",
  suzuka: "M125 363 C79 295 119 224 193 212 C257 201 280 251 331 224 C394 190 320 129 399 104 C480 77 532 142 487 202 C450 251 508 296 577 267 C662 231 724 290 682 361 C640 430 541 407 502 357 C463 305 403 331 393 393 C383 466 285 475 246 416 C218 374 156 412 125 363Z",
  bahrain: "M116 346 C84 266 138 169 241 153 C335 139 422 162 483 125 C570 72 690 133 700 235 C707 310 636 354 576 316 C514 277 461 279 429 346 C396 414 305 457 230 421 C174 394 129 393 116 346Z",
  jeddah: "M121 367 C100 286 131 192 225 165 C286 147 321 192 378 164 C433 136 463 176 508 167 C581 153 677 198 700 274 C723 352 662 409 590 388 C523 369 496 329 426 353 C350 380 313 450 234 423 C181 405 132 411 121 367Z",
  miami: "M126 352 C84 270 156 192 240 188 C317 184 342 121 425 128 C511 135 545 199 614 193 C704 186 731 280 671 341 C620 393 538 352 488 377 C416 413 365 455 278 424 C209 399 149 407 126 352Z",
  montreal: "M138 366 C86 291 132 211 216 186 C296 163 341 207 394 166 C453 120 565 141 593 211 C619 275 684 302 675 367 C664 438 555 441 507 389 C468 348 427 323 368 368 C314 410 245 434 192 410 C158 395 151 386 138 366Z",
  monaco: "M114 354 C89 293 130 251 187 247 C237 244 247 199 297 183 C350 166 386 196 419 226 C458 262 499 239 540 214 C601 178 691 223 695 292 C698 353 642 388 585 370 C532 353 496 308 447 322 C394 337 386 394 331 416 C260 445 222 374 169 392 C138 402 119 383 114 354Z",
  barcelona: "M122 354 C96 284 137 200 222 190 C301 180 340 223 399 181 C465 134 560 169 587 235 C615 302 696 295 699 363 C702 428 601 455 549 406 C511 371 468 343 418 375 C353 417 308 459 230 427 C175 404 135 400 122 354Z",
  "red-bull-ring": "M118 365 C84 301 113 235 180 213 C251 189 300 221 353 183 C414 139 485 155 517 211 C546 262 609 262 667 242 C724 223 749 304 706 353 C666 401 593 369 542 395 C474 430 401 432 349 395 C291 354 249 407 188 405 C149 404 127 392 118 365Z",
  silverstone: "M111 354 C97 291 142 209 223 197 C295 186 328 227 385 190 C451 147 546 160 568 223 C590 286 653 273 698 311 C744 351 705 423 637 419 C566 415 532 367 480 378 C408 393 394 449 317 447 C252 445 219 395 174 402 C136 408 116 385 111 354Z",
  spa: "M128 370 C82 307 126 221 211 188 C278 163 297 208 350 192 C420 172 447 92 532 120 C604 145 581 221 637 238 C718 263 725 363 663 408 C602 452 521 396 476 350 C433 307 381 322 345 370 C301 427 242 453 195 414 C165 389 149 397 128 370Z",
  hungaroring: "M122 370 C97 306 135 222 215 201 C293 181 351 216 393 176 C455 117 570 154 591 230 C609 296 686 286 703 347 C722 413 633 449 573 409 C518 372 482 331 423 375 C358 424 310 458 235 427 C173 401 136 406 122 370Z",
  zandvoort: "M117 368 C83 297 114 223 182 204 C244 186 296 210 334 169 C387 112 480 108 519 166 C553 217 521 262 570 285 C619 307 694 284 714 336 C741 406 657 448 589 421 C528 397 512 341 457 340 C400 339 365 406 309 427 C245 451 195 399 156 410 C132 417 120 397 117 368Z",
  monza: "M112 363 C94 303 129 244 197 220 C261 197 292 232 346 204 C406 172 446 93 519 116 C587 137 580 208 637 238 C707 276 724 356 674 403 C622 450 544 397 502 352 C460 307 416 320 378 372 C333 432 259 448 208 411 C171 384 131 397 112 363Z",
  madrid: "M126 356 C96 291 132 211 214 190 C289 170 331 225 389 185 C453 140 560 161 585 229 C610 296 679 278 705 336 C732 399 660 448 593 415 C526 382 490 327 431 366 C366 409 309 451 231 421 C171 398 141 393 126 356Z",
  baku: "M114 364 C84 308 121 245 182 218 C244 190 296 228 343 186 C408 127 499 149 530 204 C563 261 625 257 684 287 C737 314 720 394 659 416 C592 441 543 388 495 350 C445 311 405 345 369 391 C324 448 246 452 194 409 C157 378 131 393 114 364Z",
  singapore: "M116 361 C90 297 129 227 203 205 C275 183 315 230 371 192 C433 150 535 165 568 224 C602 285 679 291 700 352 C722 419 634 450 573 413 C518 381 478 328 423 369 C356 419 313 448 238 424 C175 404 135 407 116 361Z",
  austin: "M126 362 C90 302 128 214 215 190 C290 169 338 220 393 181 C457 136 565 170 583 239 C603 312 683 285 710 345 C740 413 655 455 592 415 C526 373 491 328 433 368 C368 413 313 458 236 426 C180 403 141 396 126 362Z",
  mexico: "M118 362 C85 297 133 225 213 201 C283 180 321 215 372 185 C436 148 550 166 584 229 C617 291 690 284 710 347 C731 414 649 456 586 414 C531 378 490 330 430 372 C365 418 304 456 232 425 C172 400 135 401 118 362Z",
  interlagos: "M125 362 C96 293 140 225 217 202 C290 180 331 229 390 188 C459 140 560 160 584 229 C606 294 687 290 706 348 C728 414 649 451 586 416 C526 382 487 333 428 370 C363 412 311 457 235 425 C176 401 141 398 125 362Z",
  "las-vegas": "M115 361 C90 303 124 235 192 210 C264 184 305 224 360 186 C429 137 530 152 564 218 C599 285 675 284 705 337 C744 405 658 452 598 417 C530 378 493 327 433 369 C367 414 308 457 235 425 C173 399 135 398 115 361Z",
  lusail: "M117 367 C84 306 123 233 200 207 C273 182 319 222 376 186 C437 147 546 157 580 223 C615 290 688 278 708 342 C731 411 645 452 583 414 C523 378 486 332 428 370 C364 414 309 458 234 425 C173 400 133 404 117 367Z",
  "yas-marina": "M120 365 C92 298 130 230 209 204 C282 180 327 221 382 183 C445 140 555 158 583 230 C610 297 689 284 709 346 C730 411 649 451 586 416 C528 382 490 331 430 371 C365 418 307 456 234 425 C174 401 137 402 120 365Z"
};

const fallbackPath = trackPaths.zandvoort;

function getTrackPath(shape: string) {
  return trackPaths[shape] ?? fallbackPath;
}

function pageTitle(view: View) {
  if (view === "teams") return "TEAM & CAR HUB";
  if (view === "seasons") return "SEASON ARCHIVE";
  return "TRACK HUB";
}

function TeamBadge({ team, large = false }: { team: Team; large?: boolean }) {
  return (
    <span
      className={`team-badge ${large ? "team-badge--large" : ""}`}
      style={{ "--team-color": team.color, "--team-secondary": team.secondary } as CSSProperties}
      aria-label={`${team.name} mark`}
    >
      {team.logo}
    </span>
  );
}

function DriverAvatar({ team, initials }: { team: Team; initials: string }) {
  return (
    <span className="driver-avatar" style={{ "--team-color": team.color } as CSSProperties}>
      {initials}
    </span>
  );
}

function CarGraphic({ team, compact = false }: { team: Team; compact?: boolean }) {
  return (
    <div className={`car-visual ${compact ? "car-visual--compact" : ""}`} style={{ "--team-color": team.color, "--team-secondary": team.secondary } as CSSProperties} aria-label={`${team.name} ${team.car} concept view`}>
      <div className="car-glow" />
      <div className="car-wing car-wing--front" />
      <div className="car-body">
        <span className="car-number">{team.position.toString().padStart(2, "0")}</span>
        <span className="car-stripe" />
      </div>
      <div className="car-cockpit" />
      <div className="car-wing car-wing--rear" />
      <div className="car-wheel car-wheel--front" />
      <div className="car-wheel car-wheel--rear" />
    </div>
  );
}

function TopBar({ view }: { view: View }) {
  return (
    <header className="topbar">
      <Link className="brand-lockup" href="/" aria-label="Trackroom home">
        <span className="brand-symbol">TR</span>
        <span>
          <strong>TRACKROOM</strong>
          <small>F1 FAN INTELLIGENCE</small>
        </span>
      </Link>
      <nav className="main-nav" aria-label="Primary navigation">
        <Link className={view === "track" ? "is-active" : ""} href="/">Track Hub <span>01</span></Link>
        <Link className={view === "teams" ? "is-active" : ""} href="/teams">Teams & Cars <span>02</span></Link>
        <Link className={view === "seasons" ? "is-active" : ""} href="/seasons">Archive <span>03</span></Link>
      </nav>
      <div className="topbar-status"><span className="status-dot" /> 2026 // LIVE SNAPSHOT</div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div><strong>TRACKROOM</strong><span>Built for the curious side of the grid.</span></div>
      <div className="footer-meta"><span>STATIC DATA // FAST BY DESIGN</span><span>NO AUDIO IN V1</span></div>
    </footer>
  );
}

function TrackMap({ circuit, selectedTeamId, onSelectTeam, zoom, orbit }: { circuit: Circuit; selectedTeamId: string; onSelectTeam: (id: string) => void; zoom: number; orbit: boolean }) {
  const path = getTrackPath(circuit.shape);
  return (
    <div className={`track-map ${orbit ? "track-map--orbit" : ""}`} style={{ "--map-scale": zoom } as CSSProperties}>
      <svg className="track-svg" viewBox="0 0 820 560" role="img" aria-label={`${circuit.name} interactive circuit map`}>
        <defs>
          <filter id="track-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <linearGradient id="track-surface" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#202832" /><stop offset="1" stopColor="#101419" /></linearGradient>
          <pattern id="track-grid" width="42" height="42" patternUnits="userSpaceOnUse"><path d="M42 0H0V42" fill="none" stroke="#ffffff" strokeOpacity=".035" /></pattern>
        </defs>
        <rect width="820" height="560" fill="url(#track-grid)" />
        <g className="map-corner-labels"><text x="30" y="46">SECTOR 01</text><text x="700" y="46">SECTOR 03</text><text x="30" y="525">SECTOR 04</text><text x="690" y="525">SECTOR 02</text></g>
        <path d={path} className="track-shadow" />
        <path d={path} className="track-glow-line" filter="url(#track-glow)" />
        <path d={path} className="track-surface-line" />
        <path d={path} className="track-centerline" />
        <g className="start-line"><path d="M105 278V332" /><path d="M111 278V332" /></g>
        {data.teams.map((team, index) => {
          const position = markerPositions[index];
          const isSelected = selectedTeamId === team.id;
          return (
            <motion.g
              key={team.id}
              className={`track-marker ${isSelected ? "is-selected" : ""}`}
              transform={`translate(${position.x} ${position.y})`}
              role="button"
              tabIndex={0}
              aria-label={`Select ${team.name}`}
              onMouseEnter={() => onSelectTeam(team.id)}
              onFocus={() => onSelectTeam(team.id)}
              onClick={() => onSelectTeam(team.id)}
              onKeyDown={(event: KeyboardEvent<SVGGElement>) => { if (event.key === "Enter" || event.key === " ") onSelectTeam(team.id); }}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: isSelected ? 1.16 : 1 }}
              transition={{ delay: index * 0.035, type: "spring", stiffness: 240, damping: 18 }}
            >
              <circle r={isSelected ? 24 : 18} className="marker-halo" style={{ fill: team.color }} />
              <circle r={isSelected ? 11 : 8} className="marker-core" style={{ fill: team.color }} />
              <text x="30" y="4" className="marker-name">{team.shortName}</text>
              <text x="30" y="19" className="marker-number">P{team.position} / {team.points} PTS</text>
            </motion.g>
          );
        })}
      </svg>
      <div className="map-float map-float--top"><span>RACE CONTROL</span><strong>{circuit.round.toString().padStart(2, "0")} / 24</strong></div>
      <div className="map-float map-float--bottom"><span>GRID STATUS</span><strong>ALL SYSTEMS GO</strong></div>
    </div>
  );
}

function QuickView({ team }: { team: Team }) {
  return (
    <motion.aside key={team.id} className="quick-view" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28 }}>
      <div className="quick-view-head"><span className="eyebrow">PIT WALL / QUICK VIEW</span><span className="live-chip"><span className="status-dot" /> SELECTED</span></div>
      <div className="quick-team-lockup"><TeamBadge team={team} large /><div><h2>{team.name}</h2><p>{team.shortName} <span>—</span> {team.engine}</p></div></div>
      <CarGraphic team={team} />
      <div className="quick-car-meta"><span><small>CAR</small><strong>{team.car}</strong></span><span><small>TEAM PTS</small><strong>{team.points}</strong></span><span><small>GRID RANK</small><strong>P{team.position}</strong></span></div>
      <div className="quick-drivers"><div className="section-kicker"><span>DRIVER LINEUP</span><span>2026</span></div>{team.drivers.map((driver) => <div className="driver-row" key={driver.short}><DriverAvatar team={team} initials={driver.initials} /><div><strong>{driver.name}</strong><span>{driver.country} <i /> {driver.points} pts</span></div><b>{driver.tag}</b></div>)}</div>
      <Link href={`/teams?team=${team.id}`} className="outline-button outline-button--full">Open team breakdown <span>↗</span></Link>
      <p className="quick-context">Trackroom maps each garage to the wider season story. Hover another marker to compare pace across the circuit.</p>
    </motion.aside>
  );
}

function TrackSelector({ circuits, selectedIndex, onSelect }: { circuits: readonly Circuit[]; selectedIndex: number; onSelect: (index: number) => void }) {
  return (
    <div className="track-selector">
      <div className="selector-header"><div><span className="eyebrow">2026 CALENDAR / 24 ROUNDS</span><h3>Move through the season</h3></div><span className="selector-count">{(selectedIndex + 1).toString().padStart(2, "0")} <i /> 24</span></div>
      <div className="selector-rail" role="tablist" aria-label="2026 circuits">
        {circuits.map((circuit, index) => <button type="button" role="tab" aria-selected={index === selectedIndex} className={`circuit-node ${index === selectedIndex ? "is-active" : ""} ${circuit.status === "complete" ? "is-complete" : ""}`} key={circuit.id} onClick={() => onSelect(index)}><span className="node-dot">{circuit.round}</span><span className="node-label">{circuit.shortName}</span></button>)}
      </div>
    </div>
  );
}

function TrackHub() {
  const upcomingIndex = data.circuits.findIndex((circuit) => circuit.id === data.upcomingCircuitId);
  const [trackIndex, setTrackIndex] = useState(upcomingIndex);
  const [selectedTeamId, setSelectedTeamId] = useState("mercedes");
  const [zoom, setZoom] = useState(1);
  const [orbit, setOrbit] = useState(false);
  const circuit = data.circuits[trackIndex];
  const selectedTeam = data.teams.find((team) => team.id === selectedTeamId) ?? data.teams[0];
  const previousCircuit = data.circuits[Math.max(trackIndex - 1, 0)];
  const nextCircuit = data.circuits[Math.min(trackIndex + 1, data.circuits.length - 1)];

  const changeTrack = (direction: number) => setTrackIndex((current) => Math.min(Math.max(current + direction, 0), data.circuits.length - 1));

  return (
    <main className="page page--track">
      <section className="hero-grid">
        <div className="hero-copy">
          <div className="hero-eyebrow"><span className="live-chip"><span className="status-dot" /> SEASON 2026</span><span>ROUND {circuit.round.toString().padStart(2, "0")} / 24</span></div>
          <h1>The grid is<br /><em>in motion.</em></h1>
          <p className="hero-deck">Explore the 2026 championship through the circuits, machines, and people turning every corner into a storyline.</p>
          <div className="hero-actions"><button type="button" className="primary-button" onClick={() => setTrackIndex(upcomingIndex)}>Next up at Zandvoort <span>→</span></button><Link className="text-link" href="/teams">Explore the grid <span>↗</span></Link></div>
          <div className="hero-note"><span className="note-line" /><span>STATIC ARCHITECTURE / BUILT TO UPDATE</span></div>
        </div>
        <div className="race-capsule"><div className="race-capsule-top"><span className="eyebrow">UPCOMING GRAND PRIX</span><span className="race-status">T−15 DAYS</span></div><div className="race-country"><span className="country-code">{circuit.country}</span><div><strong>{circuit.city}</strong><span>{circuit.name.replace(" Grand Prix", " GP")}</span></div></div><div className="race-date"><strong>{circuit.dateLabel}</strong><span>SPRINT WEEKEND <i /></span></div><div className="race-capsule-foot"><span>CIRCUIT LENGTH <strong>{circuit.length}</strong></span><span>RACE DISTANCE <strong>{circuit.distance}</strong></span></div></div>
      </section>

      <section className="track-workspace">
        <div className="workspace-head"><div><span className="eyebrow">CIRCUIT VIEW / {circuit.country}</span><h2>{circuit.name}</h2><p>{circuit.tagline}</p></div><div className="track-arrows"><button type="button" aria-label={`Previous circuit: ${previousCircuit.shortName}`} onClick={() => changeTrack(-1)} disabled={trackIndex === 0}>← <span>{previousCircuit.shortName}</span></button><button type="button" aria-label={`Next circuit: ${nextCircuit.shortName}`} onClick={() => changeTrack(1)} disabled={trackIndex === data.circuits.length - 1}><span>{nextCircuit.shortName}</span> →</button></div></div>
        <div className="workspace-grid">
          <div className="track-stage">
            <div className="stage-toolbar"><span className="stage-label"><span className="stage-pulse" /> INTERACTIVE CIRCUIT / HOVER TO INSPECT</span><div className="stage-controls"><button type="button" onClick={() => setZoom((current) => Math.max(0.86, +(current - 0.08).toFixed(2)))} aria-label="Zoom out">−</button><button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom">{Math.round(zoom * 100)}%</button><button type="button" onClick={() => setZoom((current) => Math.min(1.28, +(current + 0.08).toFixed(2)))} aria-label="Zoom in">+</button><button type="button" className={orbit ? "is-active" : ""} onClick={() => setOrbit((current) => !current)}>{orbit ? "STOP ORBIT" : "AUTO ORBIT"}</button></div></div>
            <TrackMap circuit={circuit} selectedTeamId={selectedTeamId} onSelectTeam={setSelectedTeamId} zoom={zoom} orbit={orbit} />
            <div className="stage-legend"><span><i className="legend-dot legend-dot--team" /> TEAM CHECKPOINTS</span><span><i className="legend-line" /> RACING LINE</span><span><i className="legend-dot legend-dot--selected" /> SELECTED GARAGE</span></div>
          </div>
          <QuickView team={selectedTeam} />
        </div>
        <TrackSelector circuits={data.circuits} selectedIndex={trackIndex} onSelect={setTrackIndex} />
      </section>

      <section className="signal-grid"><div className="signal-card signal-card--accent"><span className="eyebrow">THE READOUT</span><strong>22</strong><span>drivers in the 2026 field</span></div><div className="signal-card"><span className="eyebrow">NEXT CHECKPOINT</span><strong>{circuit.city}</strong><span>{circuit.laps} laps / {circuit.length}</span></div><div className="signal-card"><span className="eyebrow">FORM WATCH</span><strong>Mercedes</strong><span>379 constructor points / P1</span></div><div className="signal-card signal-card--wide"><span className="eyebrow">WHAT’S NEW</span><p>New cars, new power units, new teams. The 2026 grid is the first season of a regulation reset designed to make every lap feel less predictable.</p><Link href="/seasons" className="text-link">Open the archive <span>↗</span></Link></div></section>
    </main>
  );
}

function TeamCard({ team, onSelect }: { team: Team; onSelect: (team: Team) => void }) {
  return (
    <motion.article className="team-card" style={{ "--team-color": team.color, "--team-secondary": team.secondary } as CSSProperties} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24 }} tabIndex={0} role="button" onClick={() => onSelect(team)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onSelect(team); }}>
      <div className="team-card-top"><span className="team-rank">{team.position.toString().padStart(2, "0")}</span><TeamBadge team={team} /><span className="team-points"><strong>{team.points}</strong><small>PTS</small></span></div>
      <div className="team-card-title"><div><span className="eyebrow">{team.shortName}</span><h2>{team.name}</h2></div><span className="open-mark">↗</span></div>
      <CarGraphic team={team} compact />
      <div className="team-card-car"><span><small>MODEL</small><strong>{team.car}</strong></span><span><small>POWER UNIT</small><strong>{team.engine.replace("Mercedes-AMG F1 ", "").replace("Red Bull ", "")}</strong></span></div>
      <div className="team-card-drivers">{team.drivers.map((driver) => <div className="driver-chip" key={driver.short}><DriverAvatar team={team} initials={driver.initials} /><span><strong>{driver.name}</strong><small>{driver.country} / {driver.points} pts</small></span></div>)}</div>
      <div className="form-strip"><span>RECENT FORM</span><div>{team.form.map((value, index) => <i key={`${team.id}-${index}`} style={{ height: `${Math.max(value * 0.48, 6)}px` }} />)}</div><b>{team.position <= 3 ? "UP" : "STABLE"}</b></div>
    </motion.article>
  );
}

function TeamModal({ team, onClose }: { team: Team; onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <motion.div className="team-modal" role="dialog" aria-modal="true" aria-label={`${team.name} breakdown`} onClick={(event) => event.stopPropagation()} initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.98 }}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close team breakdown">×</button>
        <div className="modal-hero"><div><div className="quick-team-lockup"><TeamBadge team={team} large /><div><span className="eyebrow">TEAM BREAKDOWN / P{team.position}</span><h2>{team.name}</h2><p>{team.engine}</p></div></div><p className="modal-copy">A compact view of the car, the power unit, and the two drivers carrying the season forward.</p></div><CarGraphic team={team} /></div>
        <div className="modal-grid"><div className="modal-section"><div className="section-kicker"><span>TECH SPEC</span><span>{team.car}</span></div><div className="spec-grid"><span><small>CHASSIS</small><strong>{team.chassis}</strong></span><span><small>POWER UNIT</small><strong>{team.engine}</strong></span><span><small>MINIMUM WEIGHT</small><strong>{team.weight}</strong></span><span><small>CONSTRUCTOR PTS</small><strong>{team.points}</strong></span></div></div><div className="modal-section"><div className="section-kicker"><span>DRIVER HEAD-TO-HEAD</span><span>2026</span></div>{team.drivers.map((driver) => <div className="modal-driver" key={driver.short}><DriverAvatar team={team} initials={driver.initials} /><div><strong>{driver.name}</strong><span>{driver.country} / {driver.tag}</span></div><b>{driver.points}<small> pts</small></b></div>)}</div></div>
        <div className="modal-footer"><span>Tap another team card to keep comparing the grid.</span><Link href={`/?team=${team.id}`} onClick={onClose} className="outline-button">View on track <span>↗</span></Link></div>
      </motion.div>
    </div>
  );
}

function TeamsHub() {
  const [query, setQuery] = useState("");
  const [engineFilter, setEngineFilter] = useState("ALL POWER UNITS");
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const engines = ["ALL POWER UNITS", "MERCEDES", "FERRARI", "FORD", "AUDI", "HONDA"];
  const filteredTeams = useMemo(() => data.teams.filter((team) => {
    const haystack = `${team.name} ${team.shortName} ${team.engine} ${team.car} ${team.drivers.map((driver) => driver.name).join(" ")}`.toLowerCase();
    const matchesQuery = haystack.includes(query.toLowerCase());
    const matchesEngine = engineFilter === "ALL POWER UNITS" || team.engine.toUpperCase().includes(engineFilter);
    return matchesQuery && matchesEngine;
  }), [engineFilter, query]);

  return (
    <main className="page page--teams">
      <section className="subpage-hero"><div><div className="hero-eyebrow"><span className="live-chip"><span className="status-dot" /> 2026 GRID</span><span>11 CONSTRUCTORS / 22 DRIVERS</span></div><h1>Know the<br /><em>machine.</em></h1></div><div className="subpage-copy"><p>The car is never just a car. Open the full grid to inspect power units, chassis notes, driver pairings, and the season form underneath every livery.</p><div className="mini-readout"><span>CONSTRUCTOR LEADER</span><strong>Mercedes <b>379</b></strong></div></div></section>
      <section className="team-controls"><div className="search-shell"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams, drivers or chassis" aria-label="Search teams, drivers or chassis" /></div><div className="engine-tabs" role="tablist" aria-label="Filter by engine provider">{engines.map((engine) => <button type="button" role="tab" aria-selected={engineFilter === engine} className={engineFilter === engine ? "is-active" : ""} key={engine} onClick={() => setEngineFilter(engine)}>{engine}</button>)}</div></section>
      <section className="team-board"><div className="board-heading"><div><span className="eyebrow">FULL BREAKDOWN / CONSTRUCTORS</span><h2>Every garage, one view</h2></div><span className="board-count">{filteredTeams.length.toString().padStart(2, "0")} / 11 MATCHING</span></div><AnimatePresence mode="popLayout"><div className="team-grid">{filteredTeams.map((team) => <TeamCard key={team.id} team={team} onSelect={setSelectedTeam} />)}</div></AnimatePresence>{filteredTeams.length === 0 && <div className="empty-state">No team matched that search. Try a driver name, engine provider, or car model.</div>}</section>
      <section className="compare-band"><div><span className="eyebrow">HEAD-TO-HEAD SNAPSHOT</span><h2>Where the points sit.</h2></div><div className="compare-bars">{data.teams.slice(0, 5).map((team) => <div className="compare-row" key={team.id}><span style={{ color: team.color }}>{team.name}</span><div><i style={{ width: `${Math.max((team.points / 379) * 100, 2)}%`, background: team.color }} /></div><strong>{team.points}</strong></div>)}</div><Link className="outline-button" href="/seasons">Read season history <span>↗</span></Link></section>
      <AnimatePresence>{selectedTeam && <TeamModal team={selectedTeam} onClose={() => setSelectedTeam(null)} />}</AnimatePresence>
    </main>
  );
}

const seasonTopDrivers: Record<number, Array<{ position: number; name: string; team: string; points: number }>> = {
  2025: [
    { position: 1, name: "Lando Norris", team: "McLaren", points: 423 },
    { position: 2, name: "Max Verstappen", team: "Red Bull Racing", points: 421 },
    { position: 3, name: "Oscar Piastri", team: "McLaren", points: 410 },
    { position: 4, name: "George Russell", team: "Mercedes", points: 319 },
    { position: 5, name: "Charles Leclerc", team: "Ferrari", points: 242 }
  ],
  2024: [
    { position: 1, name: "Max Verstappen", team: "Red Bull Racing", points: 437 },
    { position: 2, name: "Lando Norris", team: "McLaren", points: 374 },
    { position: 3, name: "Charles Leclerc", team: "Ferrari", points: 356 },
    { position: 4, name: "Oscar Piastri", team: "McLaren", points: 292 },
    { position: 5, name: "Carlos Sainz", team: "Ferrari", points: 290 }
  ],
  2023: [
    { position: 1, name: "Max Verstappen", team: "Red Bull Racing", points: 575 },
    { position: 2, name: "Sergio Perez", team: "Red Bull Racing", points: 285 },
    { position: 3, name: "Lewis Hamilton", team: "Mercedes", points: 234 },
    { position: 4, name: "Fernando Alonso", team: "Aston Martin", points: 206 },
    { position: 5, name: "Charles Leclerc", team: "Ferrari", points: 206 }
  ]
};

function SeasonsHub() {
  const [selectedYear, setSelectedYear] = useState(2025);
  const season = data.seasons.find((item) => item.year === selectedYear) ?? data.seasons[0];
  const drivers = seasonTopDrivers[selectedYear] ?? seasonTopDrivers[2025];
  return (
    <main className="page page--seasons">
      <section className="subpage-hero subpage-hero--archive"><div><div className="hero-eyebrow"><span className="live-chip"><span className="status-dot" /> ARCHIVE ONLINE</span><span>24 ROUNDS / 75 YEARS OF F1</span></div><h1>Every lap<br /><em>leaves a mark.</em></h1></div><div className="subpage-copy"><p>Rewind the championship by season. Standings, title stories, and the data points that turn a calendar into a chapter.</p><div className="archive-stamp"><span>ARCHIVE NODE</span><strong>03</strong><span>ACTIVE SEASONS</span></div></div></section>
      <section className="archive-layout"><aside className="year-rail" aria-label="Choose an archived season"><span className="eyebrow">SEASON INDEX</span>{data.seasons.map((item) => <button type="button" className={selectedYear === item.year ? "is-active" : ""} key={item.year} onClick={() => setSelectedYear(item.year)}><span>{item.year}</span><i>{item.year === 2025 ? "LATEST" : item.year === 2024 ? "CLOSE FIGHT" : "RECORD RUN"}</i></button>)}<span className="archive-line" /></aside><motion.section key={selectedYear} className="season-detail" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}><div className="season-detail-head"><div><span className="eyebrow">{season.year} SEASON / FINAL STANDINGS</span><h2>{season.headline}</h2></div><span className="season-year">{season.year}</span></div><div className="season-winners"><div className="winner-block"><span className="eyebrow">DRIVERS’ CHAMPION</span><strong>{season.champion}</strong><span>{season.constructor}</span></div><div className="winner-block winner-block--dark"><span className="eyebrow">CONSTRUCTORS’ CHAMPION</span><strong>{season.constructor}</strong><span>{season.constructorPoints} points / {season.rounds} rounds</span></div></div><div className="archive-table-wrap"><div className="section-kicker"><span>DRIVER STANDINGS</span><span>TOP 05</span></div><table className="archive-table"><thead><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>PTS</th></tr></thead><tbody>{drivers.map((driver) => <tr key={driver.name}><td><span className={driver.position === 1 ? "table-rank table-rank--winner" : "table-rank"}>{driver.position.toString().padStart(2, "0")}</span></td><td><strong>{driver.name}</strong></td><td>{driver.team}</td><td><strong>{driver.points}</strong></td></tr>)}</tbody></table></div><div className="season-note"><span className="eyebrow">SEASON NOTE</span><p>{season.note}</p><div className="note-stats"><span><strong>{season.podiums.split(" /")[0]}</strong><small>WINS</small></span><span><strong>{season.podiums.split(" /")[1]?.trim() ?? "—"}</strong><small>PODIUMS</small></span><span><strong>{season.rounds}</strong><small>ROUNDS</small></span></div></div></motion.section></section>
      <section className="archive-footer-band"><span className="eyebrow">LOOKING BACK TO MOVE FORWARD</span><p>The 2026 season is already rewriting the shape of the grid. Browse the archive for the context behind the next overtake.</p><Link href="/" className="outline-button">Back to the track <span>↗</span></Link></section>
    </main>
  );
}

export default function F1Site({ view }: { view: View }) {
  return <div className="site-shell"><TopBar view={view} /><div className="page-kicker"><span>{pageTitle(view)}</span><i /><span>THE 2026 GRID, IN MOTION</span></div>{view === "track" && <TrackHub />}{view === "teams" && <TeamsHub />}{view === "seasons" && <SeasonsHub />}<Footer /></div>;
}
