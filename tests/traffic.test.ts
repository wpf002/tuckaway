import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TURN_AROUND_SECONDS, Traffic } from '../src/traffic';

const FRAME = 1 / 30;
const AHEAD = 4;

const ahead = (traffic: Traffic): THREE.Vector3 => {
  const car = traffic.cars[0]!;
  return new THREE.Vector3(car.pos.x + Math.sin(car.heading) * AHEAD, 0, car.pos.z + Math.cos(car.heading) * AHEAD);
};

describe('traffic', () => {
  it('turns a car around once it has waited too long behind the player', () => {
    const traffic = new Traffic(new THREE.Group(), () => 0.5, 1);
    const car = traffic.cars[0]!;
    const blocker = ahead(traffic);
    const startHeading = car.heading;
    for (let t = 0; t < TURN_AROUND_SECONDS + 1; t += FRAME) traffic.update(FRAME, [blocker]);
    const turned = Math.abs(Math.cos(car.heading - startHeading) + 1) < 0.05;
    expect(turned).toBe(true);
    expect(car.pos.distanceTo(blocker)).toBeGreaterThan(AHEAD);
  });

  it('keeps a car waiting while the wait is short', () => {
    const traffic = new Traffic(new THREE.Group(), () => 0.5, 1);
    const car = traffic.cars[0]!;
    const blocker = ahead(traffic);
    const startT = car.t;
    for (let t = 0; t < TURN_AROUND_SECONDS / 2; t += FRAME) traffic.update(FRAME, [blocker]);
    expect(car.t).toBe(startT);
  });
});
