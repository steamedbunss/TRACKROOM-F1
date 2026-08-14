import * as THREE from "three";
import type { TrackModel } from "../track/loadTrack";

//SimScene groups the renderer, camera, scene, and replaceable track meshes
export type SimScene = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  road: THREE.Mesh;
  curbs: THREE.Mesh;
  startBand: THREE.Mesh;
  ground: THREE.Mesh;
};

//createSimScene prepares the WebGL renderer, lighting, camera, and ground
export function createSimScene(canvas: HTMLCanvasElement): SimScene | null {
  //Return null when WebGL cannot be created on the current device
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }

  if (!renderer.getContext()) {
    renderer.dispose();
    return null;
  }

  //Configure the sky color, shadows, and distance fog
  renderer.setClearColor(0x87b7e0, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x87b7e0, 180, 520);

  //Create the chase camera and two complementary light sources
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 800);
  camera.position.set(0, 8, -12);

  const hemi = new THREE.HemisphereLight(0xddeeff, 0x445566, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.05);
  sun.position.set(40, 80, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.left = -120;
  sun.shadow.camera.right = 120;
  sun.shadow.camera.top = 120;
  sun.shadow.camera.bottom = -120;
  scene.add(sun);

  //Build a large ground plane beneath every possible circuit
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshStandardMaterial({ color: 0x3f7a4a, roughness: 0.9, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  //Create empty meshes that will receive circuit-specific geometry later
  const road = new THREE.Mesh();
  const curbs = new THREE.Mesh();
  const startBand = new THREE.Mesh();
  scene.add(road);
  scene.add(curbs);
  scene.add(startBand);

  return { scene, camera, renderer, road, curbs, startBand, ground };
}

//buildRoadMeshes turns center-line samples into road, curb, and start-band meshes
export function buildRoadMeshes(track: TrackModel, target: Pick<SimScene, "road" | "curbs" | "startBand" | "scene">) {
  //Release any previous circuit geometry before building the new circuit
  disposeMesh(target.road);
  disposeMesh(target.curbs);
  disposeMesh(target.startBand);

  const half = track.halfWidth;
  const samples = track.samples;
  const n = samples.length;

  const roadPositions: number[] = [];
  const curbPositions: number[] = [];
  const roadIndices: number[] = [];
  const curbIndices: number[] = [];
  const curbWidth = track.config.curbWidth ?? 0.55;

  //Build independent segment quads so tight hairpins cannot fold across themselves
  //Local bevel joins keep every triangle close to its center line
  for (let i = 0; i < n; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz) || 1;
    const normalX = -dz / length;
    const normalZ = dx / length;
    const ay = track.elevationAt(a.t);
    const by = track.elevationAt(b.t);

    const aLeft = { x: a.x - normalX * half, z: a.z - normalZ * half };
    const aRight = { x: a.x + normalX * half, z: a.z + normalZ * half };
    const bLeft = { x: b.x - normalX * half, z: b.z - normalZ * half };
    const bRight = { x: b.x + normalX * half, z: b.z + normalZ * half };

    pushQuad(
      roadPositions,
      roadIndices,
      [aLeft.x, ay + 0.02, aLeft.z],
      [aRight.x, ay + 0.02, aRight.z],
      [bLeft.x, by + 0.02, bLeft.z],
      [bRight.x, by + 0.02, bRight.z],
    );

    pushQuad(
      curbPositions,
      curbIndices,
      [aLeft.x - normalX * curbWidth, ay + 0.04, aLeft.z - normalZ * curbWidth],
      [aLeft.x, ay + 0.04, aLeft.z],
      [bLeft.x - normalX * curbWidth, by + 0.04, bLeft.z - normalZ * curbWidth],
      [bLeft.x, by + 0.04, bLeft.z],
    );
    pushQuad(
      curbPositions,
      curbIndices,
      [aRight.x, ay + 0.04, aRight.z],
      [aRight.x + normalX * curbWidth, ay + 0.04, aRight.z + normalZ * curbWidth],
      [bRight.x, by + 0.04, bRight.z],
      [bRight.x + normalX * curbWidth, by + 0.04, bRight.z + normalZ * curbWidth],
    );

    const next = samples[(i + 2) % n];
    const nextDx = next.x - b.x;
    const nextDz = next.z - b.z;
    const nextLength = Math.hypot(nextDx, nextDz) || 1;
    const nextNormalX = -nextDz / nextLength;
    const nextNormalZ = nextDx / nextLength;
    const nextLeft = { x: b.x - nextNormalX * half, z: b.z - nextNormalZ * half };
    const nextRight = { x: b.x + nextNormalX * half, z: b.z + nextNormalZ * half };

    pushTriangle(
      roadPositions,
      roadIndices,
      [b.x, by + 0.021, b.z],
      [bLeft.x, by + 0.021, bLeft.z],
      [nextLeft.x, by + 0.021, nextLeft.z],
    );
    pushTriangle(
      roadPositions,
      roadIndices,
      [b.x, by + 0.021, b.z],
      [nextRight.x, by + 0.021, nextRight.z],
      [bRight.x, by + 0.021, bRight.z],
    );

    //Fill only the outside curb gap because filling both sides bulges tight corners
    const turn = (dx / length) * (nextDz / nextLength) - (dz / length) * (nextDx / nextLength);
    if (turn > 1e-5) {
      pushQuad(
        curbPositions,
        curbIndices,
        [bLeft.x - normalX * curbWidth, by + 0.041, bLeft.z - normalZ * curbWidth],
        [bLeft.x, by + 0.041, bLeft.z],
        [nextLeft.x - nextNormalX * curbWidth, by + 0.041, nextLeft.z - nextNormalZ * curbWidth],
        [nextLeft.x, by + 0.041, nextLeft.z],
      );
    } else if (turn < -1e-5) {
      pushQuad(
        curbPositions,
        curbIndices,
        [bRight.x, by + 0.041, bRight.z],
        [bRight.x + normalX * curbWidth, by + 0.041, bRight.z + normalZ * curbWidth],
        [nextRight.x, by + 0.041, nextRight.z],
        [nextRight.x + nextNormalX * curbWidth, by + 0.041, nextRight.z + nextNormalZ * curbWidth],
      );
    }

  }

  //Upload the calculated road positions and triangle indexes to Three.js
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  target.road.geometry = roadGeo;
  target.road.material = new THREE.MeshStandardMaterial({
    color: 0x4a5d73,
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  target.road.receiveShadow = true;
  target.road.castShadow = false;

  //Upload the curb geometry and apply its light material
  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute("position", new THREE.Float32BufferAttribute(curbPositions, 3));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();
  target.curbs.geometry = curbGeo;
  target.curbs.material = new THREE.MeshStandardMaterial({
    color: 0xf2f2f2,
    roughness: 0.7,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  //Build the start and finish band at gate zero
  const gate = track.gates[0];
  if (gate) {
    const bandGeo = new THREE.BufferGeometry();
    const y = track.elevationAt(gate.t) + 0.06;
    bandGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          gate.ax,
          y,
          gate.az,
          gate.bx,
          y,
          gate.bz,
          gate.bx + gate.tangentX * 3,
          y,
          gate.bz + gate.tangentZ * 3,
          gate.ax + gate.tangentX * 3,
          y,
          gate.az + gate.tangentZ * 3,
        ],
        3,
      ),
    );
    bandGeo.setIndex([0, 1, 2, 0, 2, 3]);
    bandGeo.computeVertexNormals();
    target.startBand.geometry = bandGeo;
    target.startBand.material = new THREE.MeshStandardMaterial({
      color: 0xff6a2b,
      emissive: 0x331100,
      roughness: 0.6,
    });
  }
}

//Position3 represents one X, Y, and Z vertex used by the geometry helpers
type Position3 = [number, number, number];

//pushTriangle appends three vertices and one triangle to geometry arrays
function pushTriangle(positions: number[], indices: number[], a: Position3, b: Position3, c: Position3) {
  const base = positions.length / 3;
  positions.push(...a, ...b, ...c);
  indices.push(base, base + 1, base + 2);
}

//pushQuad appends four vertices and the two triangles that join them
function pushQuad(
  positions: number[],
  indices: number[],
  aLeft: Position3,
  aRight: Position3,
  bLeft: Position3,
  bRight: Position3,
) {
  const base = positions.length / 3;
  positions.push(...aLeft, ...aRight, ...bLeft, ...bRight);
  indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
}

//disposeMesh releases the geometry and materials owned by one mesh
function disposeMesh(mesh: THREE.Mesh) {
  mesh.geometry?.dispose();
  const mat = mesh.material;
  if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
  else mat?.dispose();
}

//disposeSimScene releases every GPU resource created for the simulation
export function disposeSimScene(sim: SimScene) {
  disposeMesh(sim.road);
  disposeMesh(sim.curbs);
  disposeMesh(sim.startBand);
  disposeMesh(sim.ground);
  sim.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else (mat as THREE.Material | undefined)?.dispose?.();
    }
  });
  sim.renderer.dispose();
}
