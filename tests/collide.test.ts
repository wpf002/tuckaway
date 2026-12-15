import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bounce, capsuleFor, contact, decayJolt, RESTITUTION } from '../src/collide';
import { ENGINE_PROFILES, engineParams } from '../src/engine-sound';
import { TOY_CAR_LENGTH, Traffic } from '../src/traffic';

const NORTH = 0;
const EAST = Math.PI / 2;

describe('capsule contact', () => {
  it('misses two cars parked side by side with a gap', () => {
    const a = capsuleFor(0, 0, NORTH, 4, 2);
    const b = capsuleFor(2.5, 0, NORTH, 4, 2);
    expect(contact(a, b)).toBeNull();
  });

  it('sees two long cars touching end to end even though their centres are far apart', () => {
    const a = capsuleFor(0, 0, NORTH, 5, 2);
    const b = capsuleFor(0, 4.6, NORTH, 5, 2);
    const c = contact(a, b)!;
    expect(c).not.toBeNull();
    expect(c.nz).toBeCloseTo(-1);
    expect(c.depth).toBeCloseTo(0.4);
  });

  it('pushes a T-boned car straight out the side it was hit on', () => {
    const a = capsuleFor(0, 0, EAST, 5, 2);
    const b = capsuleFor(0.5, 2.2, NORTH, 5, 2);
    const c = contact(a, b)!;
    expect(Math.abs(c.nx)).toBeLessThan(0.01);
    expect(c.nz).toBeCloseTo(-1);
  });
});

describe('bounce', () => {
  it('reverses a head-on hit with a little spring', () => {
    const hit = bounce(10, NORTH, { nx: 0, nz: -1, depth: 0.1 });
    expect(hit.speed).toBeCloseTo(-10 * RESTITUTION);
    expect(hit.impact).toBeCloseTo(10);
  });

  it('keeps most of the speed on a glancing hit', () => {
    const angle = Math.PI / 12;
    const hit = bounce(10, angle, { nx: -1, nz: 0, depth: 0.1 });
    expect(hit.speed).toBeGreaterThan(8);
    expect(hit.impact).toBeCloseTo(10 * Math.sin(angle));
  });

  it('leaves a vehicle that is already driving away alone', () => {
    expect(bounce(-4, NORTH, { nx: 0, nz: -1, depth: 0.1 })).toEqual({ speed: -4, impact: 0 });
  });

  it('settles a jolt within a second', () => {
    let jolt = 1;
    for (let i = 0; i < 60; i++) jolt = decayJolt(jolt, 1 / 60);
    expect(jolt).toBe(0);
  });
});

describe('traffic collisions', () => {
  const ram = (speed: number): { traffic: Traffic; driver: { pos: THREE.Vector3; heading: number; speed: number }; bump: number } => {
    const traffic = new Traffic(new THREE.Group(), () => 0.5, 1);
    const car = traffic.cars[0]!;
    const back = TOY_CAR_LENGTH / 2 + 2.4;
    const driver = {
      pos: new THREE.Vector3(car.pos.x - Math.sin(car.heading) * back, 0, car.pos.z - Math.cos(car.heading) * back),
      heading: car.heading,
      speed,
    };
    return { traffic, driver, bump: traffic.collide(driver, 5, 2.3, 1 / 60) };
  };

  it('stops the player at the car and reports a bump', () => {
    const { traffic, driver, bump } = ram(10);
    expect(bump).toBeCloseTo(1);
    expect(driver.speed).toBeLessThan(0);
    expect(traffic.cars[0]!.jolt).toBeCloseTo(1);
    expect(contact(capsuleFor(driver.pos.x, driver.pos.z, driver.heading, 5, 2.3), traffic.capsule(traffic.cars[0]!))).toBeNull();
  });

  it('lets a slow nudge slide without a bump', () => {
    const { driver, bump } = ram(1);
    expect(bump).toBe(0);
    expect(driver.speed).toBeLessThan(0.5);
  });

  it('only bumps once while the cars stay pressed together', () => {
    const { traffic, driver } = ram(10);
    driver.speed = 10;
    expect(traffic.collide(driver, 5, 2.3, 1 / 60)).toBe(0);
  });
});

describe('engine sound', () => {
  it('revs up in pitch, thump rate and level with speed', () => {
    const idle = engineParams(ENGINE_PROFILES.fire, 0);
    const flat = engineParams(ENGINE_PROFILES.fire, 1);
    expect(flat.hz).toBeGreaterThan(idle.hz);
    expect(flat.rate).toBeGreaterThan(idle.rate);
    expect(flat.gain).toBeGreaterThan(idle.gain);
    expect(engineParams(ENGINE_PROFILES.fire, 7)).toEqual(flat);
  });

  it('gives the big trucks a deeper motor than the cars', () => {
    expect(ENGINE_PROFILES.recycle.idleHz).toBeLessThan(ENGINE_PROFILES.patrol.idleHz);
    expect(ENGINE_PROFILES.fire.reverseBeep).toBe(true);
    expect(ENGINE_PROFILES.patrol.reverseBeep).toBe(false);
  });
});
