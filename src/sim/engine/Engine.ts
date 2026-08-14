import type { PaceGhost, RacePhase, GhostSession, HudSnapshot } from "../types";
import { attachInput, createInputState } from "./input";
import { FIXED_DT, clampAccum } from "./time";
import { loadTrack, type TrackModel } from "../track/loadTrack";
import { queryTrack, sampleAtPathT } from "../track/progress";
import { forwardCrossesGate } from "../track/checkpoints";
import {
  applyOffTrackDrag,
  createCarState,
  integrateCar,
  pullTowardCenter,
  type CarState,
} from "../vehicle/car";
import { createPaceGhost } from "../ghost/paceGhost";
import type { FastestDriverRow } from "../../lib/openf1/fastest";
import {
  buildRoadMeshes,
  createSimScene,
  disposeSimScene,
  type SimScene,
} from "../render/createScene";
import {
  createCarMesh,
  createF1CarMesh,
  createGhostMesh,
  loadF1CarTemplate,
  setCarPose,
} from "../render/carMesh";
import { updateChaseCamera } from "../render/chaseCamera";
import { HudBridge } from "../render/hudBridge";
import { createRacingLineGuide, type RacingLineGuide } from "../render/racingLine";
import type { Group } from "three";

//EngineOptions contains the circuit setup and callbacks supplied by React
export type EngineOptions = {
  circuitId: string;
  svgUrl: string;
  realTrackLengthMetres: number;
  ghostRow: FastestDriverRow | null;
  bestMs: number | null;
  racingLineEnabled: boolean;
  onHud: (snap: HudSnapshot) => void;
  onBest: (timeMs: number) => void;
};

//SimEngine owns physics, rendering, input, lap timing, and the ghost car
export class SimEngine {
  //These fields store the canvas, selected options, and loaded scene resources
  private canvas: HTMLCanvasElement;
  private options: EngineOptions;
  private sim: SimScene | null = null;
  private track: TrackModel | null = null;
  private car: CarState = createCarState(0, 0, 0);
  private carMesh: Group | null = null;
  private ghostMesh: Group | null = null;
  private ghost: PaceGhost | null = null;
  //These fields manage keyboard input, dashboard updates, and the animation loop
  private input = createInputState();
  private detachInput: (() => void) | null = null;
  private hud = new HudBridge();
  private raf = 0;
  private lastTimeMs = 0;
  private accum = 0;
  private previousRenderCar: CarState = createCarState(0, 0, 0);
  private previousRenderPathT = 0;
  private previousRenderRaceElapsed = 0;
  private running = false;
  private paused = false;
  private disposed = false;

  //These fields describe the current flying-lap attempt
  private phase: RacePhase = "countdown";
  private countdown = 3;
  private countdownAcc = 0;
  private racing = false;
  private raceElapsed = 0;
  private lapInvalid = false;
  private finished = false;
  private prevX = 0;
  private prevZ = 0;
  private prevSegmentIndex = 0;
  private carPathT = 0;
  private nextGateIndex = 0;
  private offTrackTime = 0;
  private gatesPassed = new Set<number>();
  private finishGap: number | null = null;
  //These cached values support the minimap, ghost display, and racing line
  private minimapPath: Array<{ x: number; z: number }> = [];
  private minimapBounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
  private ghostWorld: { x: number; z: number } | null = null;
  private ghostCourseScale: number | null = null;
  private ghostPaceCorrection: number | null = null;
  private racingLine: RacingLineGuide | null = null;

  //The constructor stores dependencies before the asynchronous start process
  constructor(canvas: HTMLCanvasElement, options: EngineOptions) {
    this.canvas = canvas;
    this.options = options;
    this.hud.setListener(options.onHud);
  }

  //start loads the track and car, creates scene objects, and begins animation
  async start() {
    //Create the base WebGL scene and stop with a readable error if unavailable
    this.sim = createSimScene(this.canvas);
    if (!this.sim) throw new Error("WebGL unavailable");

    //Load the SVG circuit and build the visible road and minimap geometry
    this.track = await loadTrack(this.options.circuitId, this.options.svgUrl);
    buildRoadMeshes(this.track, this.sim);
    this.buildMinimapCache(this.track);

    //Add the optional dynamic braking guide to the scene
    if (this.options.racingLineEnabled) {
      this.racingLine = createRacingLineGuide(this.track);
      this.sim.scene.add(this.racingLine.mesh);
    }

    //Try the licensed car model, while keeping a built-in fallback available
    let f1Template: Group | null = null;
    try {
      f1Template = await loadF1CarTemplate();
    } catch {
      // Keep the SIM playable if the optional licensed model cannot load.
    }

    this.carMesh = f1Template
      ? createF1CarMesh(f1Template, "#e10600")
      : createCarMesh("#e10600");
    this.sim.scene.add(this.carMesh);

    //Build a ghost whose pace is adjusted to the shortened arcade circuit
    if (this.options.ghostRow) {
      const realLength = this.options.realTrackLengthMetres;
      const courseScale =
        Number.isFinite(realLength) && realLength > 0
          ? this.track.totalLength / realLength
          : 1;
      const correction = this.track.config.paceCorrection ?? 1;
      const safeCorrection = Number.isFinite(correction) && correction > 0 ? correction : 1;
      const timeScale = courseScale * safeCorrection;

      this.ghostCourseScale = courseScale;
      this.ghostPaceCorrection = safeCorrection;
      this.ghost = createPaceGhost(
        this.options.ghostRow,
        this.track.config.sectorPathT,
        timeScale,
      );
      if (this.ghost) {
        this.ghostMesh = f1Template
          ? createF1CarMesh(f1Template, this.ghost.color, true)
          : createGhostMesh(this.ghost.color);
        this.sim.scene.add(this.ghostMesh);
      }
    }

    //Prepare the first attempt, connect controls, and start the render loop
    this.resetAttempt(false);
    this.detachInput = attachInput(window, this.input);
    this.bindVisibility();
    this.resize();
    window.addEventListener("resize", this.onResize);

    this.running = true;
    this.lastTimeMs = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.flushHud(true);
  }

  //retry resets the current attempt and immediately refreshes the dashboard
  retry() {
    this.resetAttempt(false);
    this.paused = false;
    this.flushHud(true);
  }

  //setPaused updates pause state and clears delayed physics time when resuming
  setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) {
      this.lastTimeMs = performance.now();
      this.accum = 0;
    }
    this.flushHud(true);
  }

  //dispose removes listeners, stops animation, and releases graphics resources
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.detachInput?.();
    this.detachInput = null;
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.sim) {
      if (this.racingLine) {
        this.sim.scene.remove(this.racingLine.mesh);
        this.racingLine.dispose();
        this.racingLine = null;
      }
      if (this.carMesh) this.sim.scene.remove(this.carMesh);
      if (this.ghostMesh) this.sim.scene.remove(this.ghostMesh);
      disposeSimScene(this.sim);
      this.sim = null;
    }
    this.hud.setListener(null);
  }

  //resetAttempt returns every lap, car, ghost, and camera value to the start
  private resetAttempt(keepPause: boolean) {
    if (!this.track) return;
    const spawn = this.track.spawn;
    this.car = createCarState(spawn.x, spawn.z, spawn.heading);
    this.prevX = spawn.x;
    this.prevZ = spawn.z;
    this.prevSegmentIndex = spawn.segmentIndex;
    this.nextGateIndex = 0;
    this.gatesPassed = new Set();
    this.offTrackTime = 0;
    this.lapInvalid = false;
    this.finished = false;
    this.finishGap = null;
    this.racing = false;
    this.raceElapsed = 0;
    this.phase = "countdown";
    this.countdown = 3;
    this.countdownAcc = 0;
    this.input.restart = false;
    this.input.pause = false;
    if (!keepPause) this.paused = false;

    this.carPathT = spawn.pathT;
    this.previousRenderCar = { ...this.car };
    this.previousRenderPathT = this.carPathT;
    this.previousRenderRaceElapsed = this.raceElapsed;
    const carY = this.track.elevationAt(this.carPathT);
    if (this.carMesh) setCarPose(this.carMesh, this.car.x, carY, this.car.z, this.car.heading);
    if (this.ghostMesh) {
      const pose = sampleAtPathT(this.track, 0);
      setCarPose(this.ghostMesh, pose.x, pose.y, pose.z, pose.heading);
      this.ghostMesh.visible = false;
    }
    if (this.sim) {
      this.sim.camera.position.set(
        this.car.x - Math.sin(this.car.heading) * 11,
        carY + 4.2,
        this.car.z - Math.cos(this.car.heading) * 11,
      );
      this.sim.camera.lookAt(this.car.x, carY + 0.6, this.car.z);
    }
  }

  //bindVisibility pauses the simulation when the browser tab is hidden
  private bindVisibility() {
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  //onVisibility updates timing safely when the tab becomes hidden or visible
  private onVisibility = () => {
    if (document.hidden) {
      this.paused = true;
    } else {
      this.paused = false;
      this.lastTimeMs = performance.now();
      this.accum = 0;
    }
    this.flushHud(true);
  };

  private onResize = () => this.resize();

  //resize matches the renderer and camera to the current canvas container
  private resize() {
    if (!this.sim) return;
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth || window.innerWidth;
    const height = parent?.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.sim.renderer.setPixelRatio(dpr);
    this.sim.renderer.setSize(width, height, false);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.sim.camera.aspect = width / Math.max(1, height);
    this.sim.camera.updateProjectionMatrix();
  }

  //frame advances fixed physics steps and then renders an interpolated frame
  private frame = (nowMs: number) => {
    if (this.disposed || !this.running || !this.sim || !this.track) return;
    this.raf = requestAnimationFrame(this.frame);

    const dtDisplay = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;

    if (this.input.pause) {
      this.input.pause = false;
      this.paused = !this.paused;
      if (!this.paused) {
        this.lastTimeMs = nowMs;
        this.accum = 0;
      }
      this.flushHud(true);
    }

    //Run as many fixed physics updates as the accumulated time requires
    if (!this.paused) {
      this.accum = clampAccum(this.accum + dtDisplay);
      while (this.accum >= FIXED_DT) {
        this.previousRenderCar = { ...this.car };
        this.previousRenderPathT = this.carPathT;
        this.previousRenderRaceElapsed = this.raceElapsed;
        this.physicsStep(FIXED_DT);
        this.accum -= FIXED_DT;
      }
    }

    //Interpolate between physics states to keep visible movement smooth
    const alpha = Math.min(1, Math.max(0, this.accum / FIXED_DT));
    const renderCar = interpolateCar(this.previousRenderCar, this.car, alpha);
    const renderPathT = interpolateWrappedProgress(this.previousRenderPathT, this.carPathT, alpha);
    const renderRaceElapsed = lerp(this.previousRenderRaceElapsed, this.raceElapsed, alpha);
    const zoom = this.track.config.cameraZoom ?? 1;
    const carY = this.track.elevationAt(renderPathT);
    updateChaseCamera(this.sim.camera, renderCar, carY, Math.min(0.05, Math.max(0, dtDisplay)), zoom);
    if (this.carMesh) setCarPose(this.carMesh, renderCar.x, carY, renderCar.z, renderCar.heading);
    this.racingLine?.update(renderPathT, renderCar.speed);

    //Place the ghost at the position expected for the interpolated race time
    if (this.ghost && this.ghostMesh && this.racing) {
      const g = this.ghost.progressAt(renderRaceElapsed);
      const pose = sampleAtPathT(this.track, g.pathT);
      setCarPose(this.ghostMesh, pose.x, pose.y, pose.z, pose.heading);
      this.ghostMesh.visible = true;
      this.ghostWorld = { x: pose.x, z: pose.z };
    } else if (!this.racing) {
      this.ghostWorld = null;
    }

    this.sim.renderer.render(this.sim.scene, this.sim.camera);
    this.hud.maybeFlush(nowMs / 1000, this.snapshot());
  };

  //physicsStep updates one fixed slice of driving and lap state
  private physicsStep(dt: number) {
    if (!this.track) return;

    if (this.input.restart) {
      this.input.restart = false;
      this.resetAttempt(false);
      this.flushHud(true);
      return;
    }

    //Hold the car during the three-second countdown
    if (this.phase === "countdown") {
      this.countdownAcc += dt;
      if (this.countdownAcc >= 1) {
        this.countdownAcc = 0;
        this.countdown -= 1;
        if (this.countdown <= 0) {
          this.phase = "armed";
          this.countdown = 0;
        }
      }
      this.prevX = this.car.x;
      this.prevZ = this.car.z;
      return;
    }

    if (this.finished) {
      this.prevX = this.car.x;
      this.prevZ = this.car.z;
      return;
    }

    const wasRacing = this.racing;
    this.prevX = this.car.x;
    this.prevZ = this.car.z;

    //Allow driving after the countdown, including on an invalidated lap
    const canDrive = this.phase === "armed" || this.phase === "racing" || this.phase === "invalid";
    if (canDrive) {
      integrateCar(this.car, this.input, dt);
    }

    //Project the new car position onto the nearest part of the track
    const recover = Math.hypot(this.car.x - this.prevX, this.car.z - this.prevZ) > this.track.halfWidth * 3;
    const q = queryTrack(this.track, this.car.x, this.car.z, this.prevSegmentIndex, { recover });
    this.prevSegmentIndex = q.segmentIndex;
    this.carPathT = q.pathT;

    applyOffTrackDrag(this.car, q.onTrack, q.lateral, this.track.halfWidth, dt);
    pullTowardCenter(this.car, q.x, q.z, q.lateral, this.track.halfWidth, dt);

    //Allow a short off-track grace period before resetting or invalidating
    const grace = this.track.config.offTrackGraceSec ?? 0.65;
    if (!q.onTrack) {
      this.offTrackTime += dt;
      if (!this.racing) {
        // Pre-race: force respawn to spawn, don't invalidate.
        if (this.offTrackTime > grace) {
          this.resetToSpawnSoft();
        }
      } else if (this.offTrackTime > grace) {
        this.lapInvalid = true;
        this.phase = "invalid";
      }
    } else {
      this.offTrackTime = 0;
    }

    if (wasRacing) {
      this.raceElapsed += dt;
    }

    this.handleGates(q.pathT);

    void q;
  }

  //handleGates enforces checkpoint order and detects lap start and finish
  private handleGates(playerPathT: number) {
    if (!this.track) return;
    if (this.phase === "countdown") return;

    const velX = Math.sin(this.car.heading) * this.car.speed;
    const velZ = Math.cos(this.car.heading) * this.car.speed;
    const gates = this.track.gates;

    //Check the next expected gate and treat the start and finish gate specially
    for (const gate of gates) {
      if (
        !forwardCrossesGate(gate, this.prevX, this.prevZ, this.car.x, this.car.z, velX, velZ)
      ) {
        continue;
      }

      if (gate.index === 0) {
        if (!this.racing) {
          //The first forward start-line crossing starts the clock at zero
          this.racing = true;
          this.raceElapsed = 0;
          this.phase = this.lapInvalid ? "invalid" : "racing";
          this.nextGateIndex = 1 % gates.length;
          this.gatesPassed = new Set([0]);
          if (this.ghostMesh) this.ghostMesh.visible = true;
        } else if (this.gatesPassed.size >= gates.length && this.nextGateIndex === 0) {
          //A second start-line crossing finishes the lap after every gate was passed
          this.finished = true;
          this.phase = this.lapInvalid ? "invalid" : "finished";
          if (this.ghost) {
            this.finishGap = this.raceElapsed - this.ghost.lapSeconds;
          } else {
            this.finishGap = null;
          }
          if (!this.lapInvalid) {
            const ms = Math.round(this.raceElapsed * 1000);
            this.options.bestMs =
              this.options.bestMs == null ? ms : Math.min(this.options.bestMs, ms);
            this.options.onBest(ms);
          }
          this.flushHud(true);
        }
        continue;
      }

      if (gate.index === this.nextGateIndex) {
        this.gatesPassed.add(gate.index);
        this.nextGateIndex = (gate.index + 1) % gates.length;
      }
    }

    void playerPathT;
  }

  //resetToSpawnSoft returns a pre-race off-track car without restarting the setup
  private resetToSpawnSoft() {
    if (!this.track) return;
    const spawn = this.track.spawn;
    this.car.x = spawn.x;
    this.car.z = spawn.z;
    this.car.heading = spawn.heading;
    this.car.speed = 0;
    this.prevX = spawn.x;
    this.prevZ = spawn.z;
    this.prevSegmentIndex = spawn.segmentIndex;
    this.carPathT = spawn.pathT;
    this.previousRenderCar = { ...this.car };
    this.previousRenderPathT = this.carPathT;
    this.previousRenderRaceElapsed = this.raceElapsed;
    this.offTrackTime = 0;
  }

  //buildMinimapCache samples a lightweight path and calculates its outside bounds
  private buildMinimapCache(track: TrackModel) {
    const step = Math.max(1, Math.floor(track.samples.length / 96));
    const path: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < track.samples.length; i += step) {
      path.push({ x: track.samples[i].x, z: track.samples[i].z });
    }
    if (path.length && (path[0].x !== path[path.length - 1].x || path[0].z !== path[path.length - 1].z)) {
      path.push({ ...path[0] });
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of path) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    this.minimapPath = path;
    this.minimapBounds = { minX, maxX, minZ, maxZ };
  }

  //snapshot converts internal engine state into data that React can display
  private snapshot(): HudSnapshot {
    let gapSeconds: number | null = null;
    if (this.racing && this.ghost && !this.finished) {
      const q = this.track
        ? queryTrack(this.track, this.car.x, this.car.z, this.prevSegmentIndex)
        : null;
      const pathT = Math.min(1, Math.max(1e-6, q?.pathT ?? 0));
      gapSeconds = this.raceElapsed - this.ghost.expectedTimeAt(pathT);
    }
    if (this.finished) {
      gapSeconds = this.finishGap;
    }

    return {
      phase: this.phase,
      paused: this.paused,
      countdown: this.phase === "countdown" ? this.countdown : null,
      raceElapsed: this.raceElapsed,
      bestMs: this.options.bestMs,
      gapSeconds: this.racing || this.finished ? gapSeconds : null,
      lapInvalid: this.lapInvalid,
      ghostLabel: this.ghost?.label ?? null,
      ghostRealLapSeconds: this.ghost?.realLapSeconds ?? null,
      ghostAdjustedLapSeconds: this.ghost?.lapSeconds ?? null,
      ghostCourseScale: this.ghost ? this.ghostCourseScale : null,
      ghostPaceCorrection: this.ghost ? this.ghostPaceCorrection : null,
      ghostFinished: this.ghost ? this.ghost.progressAt(this.raceElapsed).finished : false,
      finished: this.finished,
      finishGapSeconds: this.finishGap,
      speedMps: Math.abs(this.car.speed),
      minimap: this.minimapPath.length
        ? {
            path: this.minimapPath,
            bounds: this.minimapBounds,
            player: { x: this.car.x, z: this.car.z, heading: this.car.heading },
            ghost: this.racing ? this.ghostWorld : null,
          }
        : null,
    };
  }

  //flushHud asks the bridge to deliver a dashboard update
  private flushHud(force = false) {
    this.hud.maybeFlush(performance.now() / 1000, this.snapshot(), force);
  }
}

//Export GhostSession from this module to keep the public type path convenient
export type { GhostSession };

//lerp performs straight-line interpolation between two numbers
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

//interpolateAngle follows the shortest direction between two headings
function interpolateAngle(a: number, b: number, t: number) {
  const difference = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + difference * t;
}

//interpolateWrappedProgress handles the lap boundary between one and zero
function interpolateWrappedProgress(a: number, b: number, t: number) {
  let difference = b - a;
  if (difference > 0.5) difference -= 1;
  else if (difference < -0.5) difference += 1;
  const value = a + difference * t;
  return ((value % 1) + 1) % 1;
}

//interpolateCar creates the smooth visual car state between physics updates
function interpolateCar(previous: CarState, current: CarState, alpha: number): CarState {
  return {
    x: lerp(previous.x, current.x, alpha),
    z: lerp(previous.z, current.z, alpha),
    heading: interpolateAngle(previous.heading, current.heading, alpha),
    speed: lerp(previous.speed, current.speed, alpha),
  };
}
