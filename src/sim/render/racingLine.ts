import * as THREE from "three";
import { CAR } from "../vehicle/car";
import { sampleAtPathT } from "../track/progress";
import type { TrackModel } from "../track/loadTrack";

//These constants control how far the braking guide extends in front of the car
const GUIDE_COUNT = 78;
const GUIDE_START_METRES = 5;
const GUIDE_SPACING_METRES = 1.5;
const CURVATURE_LOOK_SEGMENTS = 4;
const SAFE_LATERAL_ACCEL = 24;
const PLANNED_BRAKING_DECEL = 32;

//Reuse colors and transformation objects to avoid allocations during animation
const green = new THREE.Color(0x35f28b);
const yellow = new THREE.Color(0xffcf45);
const red = new THREE.Color(0xff3b30);
const instanceMatrix = new THREE.Matrix4();
const instancePosition = new THREE.Vector3();
const instanceScale = new THREE.Vector3(1, 1, 1);
const instanceRotation = new THREE.Quaternion();
const yAxis = new THREE.Vector3(0, 1, 0);

//RacingLineGuide exposes the instanced mesh, update method, and cleanup method
export type RacingLineGuide = {
  mesh: THREE.InstancedMesh;
  update: (playerPathT: number, playerSpeed: number) => void;
  dispose: () => void;
};

//createRacingLineGuide builds the colored speed markers shown ahead of the player
export function createRacingLineGuide(track: TrackModel): RacingLineGuide {
  //Calculate safe speed targets once and create one reusable marker geometry
  const targetSpeeds = buildTargetSpeedProfile(track);
  const geometry = new THREE.BoxGeometry(0.5, 0.025, 1.12);
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, GUIDE_COUNT);
  mesh.name = "dynamic-racing-line";
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  //update moves each marker ahead of the player and assigns its current color
  const update = (playerPathT: number, playerSpeed: number) => {
    const speed = Math.abs(playerSpeed);

    for (let index = 0; index < GUIDE_COUNT; index += 1) {
      const distanceAhead = GUIDE_START_METRES + index * GUIDE_SPACING_METRES;
      const pathT = wrapProgress(playerPathT + distanceAhead / track.totalLength);
      const pose = sampleAtPathT(track, pathT);
      const targetSpeed = speedAtProgress(targetSpeeds, pathT);

      instancePosition.set(pose.x, pose.y + 0.085, pose.z);
      instanceRotation.setFromAxisAngle(yAxis, pose.heading);
      instanceMatrix.compose(instancePosition, instanceRotation, instanceScale);
      mesh.setMatrixAt(index, instanceMatrix);
      mesh.setColorAt(index, guideColor(speed, targetSpeed));
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  update(0, 0);

  return {
    mesh,
    update,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

//buildTargetSpeedProfile estimates a safe speed for every segment from curvature
function buildTargetSpeedProfile(track: TrackModel) {
  const segments = track.segments;
  const count = segments.length;
  const speeds = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    const previous = segments[wrapIndex(index - CURVATURE_LOOK_SEGMENTS, count)];
    const next = segments[wrapIndex(index + CURVATURE_LOOK_SEGMENTS, count)];
    const dot = THREE.MathUtils.clamp(
      previous.tangentX * next.tangentX + previous.tangentZ * next.tangentZ,
      -1,
      1,
    );
    const angle = Math.acos(dot);
    let arcLength = 0;
    for (let step = -CURVATURE_LOOK_SEGMENTS; step < CURVATURE_LOOK_SEGMENTS; step += 1) {
      arcLength += segments[wrapIndex(index + step, count)].length;
    }
    const curvature = angle / Math.max(arcLength, 1e-3);
    const cornerSpeed = Math.sqrt(SAFE_LATERAL_ACCEL / Math.max(curvature, 1e-5));
    speeds[index] = THREE.MathUtils.clamp(cornerSpeed, 9, CAR.maxSpeed);
  }

  //Propagate each corner's speed backward using achievable arcade braking
  for (let pass = 0; pass < 3; pass += 1) {
    for (let index = count - 1; index >= 0; index -= 1) {
      const nextIndex = (index + 1) % count;
      const allowable = Math.sqrt(
        speeds[nextIndex] * speeds[nextIndex] +
          2 * PLANNED_BRAKING_DECEL * segments[index].length,
      );
      speeds[index] = Math.min(speeds[index], allowable);
    }
  }

  return speeds;
}

//speedAtProgress interpolates the target speed at a normalized lap position
function speedAtProgress(speeds: Float32Array, pathT: number) {
  if (!speeds.length) return CAR.maxSpeed;
  const position = wrapProgress(pathT) * speeds.length;
  const left = Math.floor(position) % speeds.length;
  const right = (left + 1) % speeds.length;
  const fraction = position - Math.floor(position);
  return THREE.MathUtils.lerp(speeds[left], speeds[right], fraction);
}

//guideColor changes from green to yellow or red as braking becomes necessary
function guideColor(playerSpeed: number, targetSpeed: number) {
  if (playerSpeed > targetSpeed + 1.2) return red;
  if (playerSpeed > targetSpeed * 0.82 || targetSpeed < CAR.maxSpeed * 0.55) return yellow;
  return green;
}

//wrapProgress keeps normalized lap progress between zero and one
function wrapProgress(value: number) {
  return ((value % 1) + 1) % 1;
}

//wrapIndex keeps a segment index inside the circular segment array
function wrapIndex(value: number, count: number) {
  return ((value % count) + count) % count;
}
