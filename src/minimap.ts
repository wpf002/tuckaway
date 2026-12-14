import type * as THREE from 'three';
import { PAL } from './config';
import { lineAt } from './grid';

const MAP_PX = 240;
/** World units from the town centre to the map's edge. */
const MAP_REACH = 92;
const PULSE_BASE_PX = 15;
const PULSE_SPEED = 6;
const PULSE_SWING_PX = 4;
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** Top-down map: roads, the pulsing job target, and an arrow for the player. */
export function drawMinimap(g: CanvasRenderingContext2D, pos: THREE.Vector3, heading: number, target: THREE.Vector3 | null, t: number): void {
  const S = MAP_PX;
  const k = S / 2 / MAP_REACH;
  const mx = (x: number): number => S / 2 + x * k;
  g.fillStyle = hex(PAL.grass);
  g.fillRect(0, 0, S, S);
  g.strokeStyle = hex(PAL.road);
  g.lineWidth = 7.5;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const c = mx(lineAt(i));
    g.moveTo(c, mx(lineAt(0)));
    g.lineTo(c, mx(lineAt(6)));
    g.moveTo(mx(lineAt(0)), c);
    g.lineTo(mx(lineAt(6)), c);
  }
  g.stroke();
  if (target) {
    const pulse = PULSE_BASE_PX + Math.sin(t * PULSE_SPEED) * PULSE_SWING_PX;
    g.fillStyle = '#ffdf3a';
    g.strokeStyle = hex(PAL.ink);
    g.lineWidth = 5;
    g.beginPath();
    g.arc(mx(target.x), mx(target.z), pulse, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.save();
  g.translate(mx(pos.x), mx(pos.z));
  g.rotate(-heading);
  g.fillStyle = hex(PAL.tangerine);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, 22);
  g.lineTo(15, -15);
  g.lineTo(0, -7);
  g.lineTo(-15, -15);
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
}
