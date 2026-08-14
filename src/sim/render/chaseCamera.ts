import * as THREE from "three";
import type { CarState } from "../vehicle/car";

//updateChaseCamera smoothly positions the camera behind the player's car
export function updateChaseCamera(
  camera: THREE.PerspectiveCamera,
  car: CarState,
  carY: number,
  dt: number,
  zoom = 1,
) {
  //Scale the camera distance and height with the current zoom level
  const back = 11 * zoom;
  const up = 4.2 * zoom;
  const lookAhead = 10;

  //Calculate the ideal camera position behind and above the car
  const desiredX = car.x - Math.sin(car.heading) * back;
  const desiredZ = car.z - Math.cos(car.heading) * back;
  const desiredY = carY + up;

  //Use frame-rate-independent smoothing to move toward the ideal position
  const follow = 1 - Math.exp(-4.5 * dt);
  camera.position.x += (desiredX - camera.position.x) * follow;
  camera.position.y += (desiredY - camera.position.y) * follow;
  camera.position.z += (desiredZ - camera.position.z) * follow;

  //Aim ahead of the car so the driver can see the approaching track
  const lookX = car.x + Math.sin(car.heading) * lookAhead;
  const lookZ = car.z + Math.cos(car.heading) * lookAhead;
  camera.lookAt(lookX, carY + 0.6, lookZ);
}
