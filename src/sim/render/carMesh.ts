import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

//These values identify the optional model and its desired in-game length
const F1_MODEL_URL = "/models/low-poly-f1/scene.gltf";
const TARGET_CAR_LENGTH = 4.8;
let f1TemplatePromise: Promise<THREE.Group> | null = null;

//loadF1CarTemplate downloads and normalizes the model only once
export function loadF1CarTemplate() {
  if (!f1TemplatePromise) {
    f1TemplatePromise = new GLTFLoader().loadAsync(F1_MODEL_URL).then(({ scene }) => normalizeF1Model(scene));
  }
  return f1TemplatePromise;
}

//createF1CarMesh clones the detailed model and applies player or ghost materials
export function createF1CarMesh(
  template: THREE.Group,
  color = "#e10600",
  ghost = false,
): THREE.Group {
  const clone = template.clone(true);
  const tint = new THREE.Color(color);

  //Clone every material so tint and transparency do not change the template
  clone.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;

    const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
    const materials = sourceMaterials.map((source) => {
      const material = source.clone();
      if (ghost) {
        material.transparent = true;
        material.opacity = 0.42;
        material.depthWrite = false;
        if (material instanceof THREE.MeshStandardMaterial) {
          material.color.lerp(tint, 0.55);
          material.emissive.copy(tint).multiplyScalar(0.08);
        }
      }
      return material;
    });

    object.material = Array.isArray(object.material) ? materials : materials[0];
    object.castShadow = !ghost;
    object.receiveShadow = !ghost;
  });

  return clone;
}

//normalizeF1Model rotates, scales, and centers an imported model for the game
function normalizeF1Model(scene: THREE.Group) {
  const wrapper = new THREE.Group();
  wrapper.name = "low-poly-f1";
  wrapper.add(scene);

  scene.updateMatrixWorld(true);
  let bounds = new THREE.Box3().setFromObject(scene);
  const initialSize = bounds.getSize(new THREE.Vector3());

  //The game treats positive Z as forward, so rotate assets exported along X
  if (initialSize.x > initialSize.z) {
    scene.rotation.y += Math.PI / 2;
    scene.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(scene);
  }

  const size = bounds.getSize(new THREE.Vector3());
  const scale = TARGET_CAR_LENGTH / Math.max(size.z, 1e-6);
  scene.scale.multiplyScalar(scale);
  scene.updateMatrixWorld(true);

  bounds = new THREE.Box3().setFromObject(scene);
  const center = bounds.getCenter(new THREE.Vector3());
  scene.position.x -= center.x;
  scene.position.y -= bounds.min.y;
  scene.position.z -= center.z;
  scene.updateMatrixWorld(true);

  return wrapper;
}

//createCarMesh builds a simple fallback car from basic box geometry
export function createCarMesh(color = "#e10600"): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6, metalness: 0.1 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.55, metalness: 0.05 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 3.4), bodyMat);
  body.position.y = 0.35;
  body.castShadow = true;
  group.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.28, 1.2), bodyMat);
  nose.position.set(0, 0.28, 2.0);
  nose.castShadow = true;
  group.add(nose);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 1.1), darkMat);
  cockpit.position.set(0, 0.62, 0.15);
  group.add(cockpit);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.45), whiteMat);
  wing.position.set(0, 0.55, -1.55);
  group.add(wing);

  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.35), whiteMat);
  frontWing.position.set(0, 0.18, 2.45);
  group.add(frontWing);

  return group;
}

//createGhostMesh turns the fallback car into a translucent ghost
export function createGhostMesh(color = "#88aaff"): THREE.Group {
  const mesh = createCarMesh(color);
  mesh.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material as THREE.MeshStandardMaterial;
      const ghostMat = mat.clone();
      ghostMat.transparent = true;
      ghostMat.opacity = 0.45;
      ghostMat.depthWrite = false;
      obj.material = ghostMat;
      obj.castShadow = false;
    }
  });
  return mesh;
}

//setCarPose places and rotates either car mesh in the Three.js scene
export function setCarPose(group: THREE.Group, x: number, y: number, z: number, heading: number) {
  group.position.set(x, y, z);
  group.rotation.y = heading;
}
