//CarState stores the player's current position, heading, and speed
export type CarState = {
  x: number;
  z: number;
  heading: number;
  speed: number;
};

//CarInput contains the driving controls used during one physics update
export type CarInput = {
  forward: boolean;
  brake: boolean;
  reverse: boolean;
  left: boolean;
  right: boolean;
};

//CAR contains the shared arcade handling values used by the physics calculations
export const CAR = {
  maxSpeed: 62,
  reverseMax: 12,
  accel: 28,
  brake: 48,
  coast: 6,
  reverseAccel: 18,
  steerRate: 2.35,
  steerSpeedFactor: 0.55,
  grip: 7.5,
};

//createCarState places a stopped car at the requested starting pose
export function createCarState(x: number, z: number, heading: number): CarState {
  return { x, z, heading, speed: 0 };
}

//integrateCar advances the car state by one physics step
export function integrateCar(car: CarState, input: CarInput, dt: number) {
  //Reduce steering sensitivity as the car travels faster
  const speedAbs = Math.abs(car.speed);
  const steerAuth = 1 / (1 + speedAbs * CAR.steerSpeedFactor * 0.045);
  let steer = 0;
  if (input.left) steer += 1;
  if (input.right) steer -= 1;
  if (steer !== 0 && speedAbs > 0.4) {
    const dir = car.speed >= 0 ? 1 : -1;
    car.heading += steer * CAR.steerRate * steerAuth * dir * dt;
  }

  //Choose braking, forward acceleration, reverse acceleration, or coasting
  if (input.brake) {
    if (car.speed > 0.15) car.speed = Math.max(0, car.speed - CAR.brake * dt);
    else if (car.speed < -0.15) car.speed = Math.min(0, car.speed + CAR.brake * dt);
    else car.speed = 0;
  } else if (input.forward) {
    car.speed += CAR.accel * dt;
  } else if (input.reverse) {
    car.speed -= CAR.reverseAccel * dt;
  } else {
    if (car.speed > 0) car.speed = Math.max(0, car.speed - CAR.coast * dt);
    else if (car.speed < 0) car.speed = Math.min(0, car.speed + CAR.coast * dt);
  }

  //Clamp speed to the allowed range before updating the world position
  car.speed = Math.min(CAR.maxSpeed, Math.max(-CAR.reverseMax, car.speed));

  car.x += Math.sin(car.heading) * car.speed * dt;
  car.z += Math.cos(car.heading) * car.speed * dt;
}

//applyOffTrackDrag slows the car and nudges it back when it leaves the road
export function applyOffTrackDrag(car: CarState, onTrack: boolean, lateral: number, halfWidth: number, dt: number) {
  if (onTrack) return;
  car.speed *= Math.exp(-3.2 * dt);
  if (Math.abs(car.speed) > 18) car.speed *= Math.exp(-1.5 * dt);

  //Measure how far the car has moved beyond the track boundary
  const overshoot = Math.abs(lateral) - halfWidth;
  if (overshoot > 0) {
    const push = Math.min(overshoot, 14) * 2.8 * dt;
    const sign = lateral >= 0 ? -1 : 1;
    const nx = -Math.cos(car.heading);
    const nz = Math.sin(car.heading);
    car.x += nx * sign * push * 0.15;
    car.z += nz * sign * push * 0.15;
  }
}

//pullTowardCenter applies a stronger correction when the car is far off track
export function pullTowardCenter(car: CarState, projX: number, projZ: number, lateral: number, halfWidth: number, dt: number) {
  if (Math.abs(lateral) <= halfWidth) return;
  const t = Math.min(1, 4 * dt);
  car.x += (projX - car.x) * t * 0.35;
  car.z += (projZ - car.z) * t * 0.35;
}
