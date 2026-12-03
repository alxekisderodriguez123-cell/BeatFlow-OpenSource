import type { ConcreteNoteShape, QualityLevel } from '../../types/game';
import type { CameraRig, ProjectedPoint } from '../CameraRig';
import { hexWithAlpha } from '../noteColorPalette';
import {
  HIT_LINE_Z,
  SPAWN_Z,
  type ActiveNoteRenderItem,
  type TrackLayout,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Renders 2.5D extruded notes, full-casilla Hold ribbons, seamless multi-turn Slide
 * trajectories, glossy runway reflections, and Creator color modes in Painter's order.
 */
export class NoteRenderer25D {
  private pHead: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pTL: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pTR: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pBL: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pBR: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pCapTL: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pCapTR: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pA: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pB: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };
  private pRefl: ProjectedPoint = { x: 0, y: 0, depth: 1, scale: 1 };

  // Pre-allocated spline vertex buffers for seamless Slide trajectory rendering (zero GC)
  private slideLX: number[] = new Array(80).fill(0);
  private slideLY: number[] = new Array(80).fill(0);
  private slideRX: number[] = new Array(80).fill(0);
  private slideRY: number[] = new Array(80).fill(0);
  private slideCX: number[] = new Array(80).fill(0);
  private slideCY: number[] = new Array(80).fill(0);
  private slideScale: number[] = new Array(80).fill(1);
  private slideValid: boolean[] = new Array(80).fill(false);

  public renderNotes(
    ctx: CanvasRenderingContext2D,
    cameraRig: CameraRig,
    width: number,
    height: number,
    notes: ActiveNoteRenderItem[],
    layout: TrackLayout,
    currentTime: number,
    noteSpeed: number,
    elapsed: number,
    glowScale: number,
    reflectionQuality: QualityLevel,
  ): void {
    if (notes.length === 0) return;

    // Sort back-to-front (smaller Z = farther from camera = draw first)
    notes.sort((a, b) => a.z - b.z);

    ctx.save();
    for (let i = 0; i < notes.length; i++) {
      const item = notes[i];
      const n = item.data;

      // 1. Render Hold or Slide path behind the start casilla head
      if (n.kind === 'hold' && n.durationSec && n.durationSec > 0.05) {
        this.drawHoldTail(
          ctx,
          cameraRig,
          width,
          height,
          item,
          layout,
          elapsed,
          glowScale,
        );
      } else if (n.kind === 'slide' && n.slidePath && n.slidePath.length >= 2) {
        this.drawSlideRibbon(
          ctx,
          cameraRig,
          width,
          height,
          item,
          layout,
          currentTime,
          noteSpeed,
          elapsed,
          glowScale,
        );
      }

      // 2. Render Note Head (if SLIDE already started, skip stationary head so active orb glides cleanly)
      if (n.kind === 'slide' && item.slideActive) {
        continue;
      }

      const laneX = layout.laneX[n.lane] ?? 0;
      const headZ = item.holdStarted ? Math.max(HIT_LINE_Z, item.z) : item.z;
      if (headZ < SPAWN_Z - 1 || headZ > 5.0) continue;

      if (!cameraRig.projectPointInto(laneX, 0.16, headZ, width, height, this.pHead)) {
        continue;
      }

      const halfW = 0.44 * layout.noteScaleX;
      const halfD = 0.34;
      if (
        !cameraRig.projectPointInto(laneX - halfW, 0.16, headZ - halfD, width, height, this.pTL) ||
        !cameraRig.projectPointInto(laneX + halfW, 0.16, headZ - halfD, width, height, this.pTR) ||
        !cameraRig.projectPointInto(laneX - halfW, 0.16, headZ + halfD, width, height, this.pBL) ||
        !cameraRig.projectPointInto(laneX + halfW, 0.16, headZ + halfD, width, height, this.pBR)
      ) {
        continue;
      }

      const depthFade = clamp((headZ - SPAWN_Z) / 7.5, 0.18, 1.0) * item.opacity;
      if (depthFade <= 0.02) continue;

      // Glossy reflection on track surface beneath note
      if (reflectionQuality !== 'low' && headZ > -38) {
        if (cameraRig.projectPointInto(laneX, 0.01, headZ, width, height, this.pRefl)) {
          const rx = Math.max(10, (this.pBR.x - this.pBL.x) * 0.68);
          const ry = Math.max(5, rx * 0.36);
          const rg = ctx.createRadialGradient(
            this.pRefl.x,
            this.pRefl.y + ry * 0.25,
            1,
            this.pRefl.x,
            this.pRefl.y + ry * 0.25,
            rx,
          );
          const reflAlpha = (reflectionQuality === 'high' ? 0.38 : 0.24) * depthFade;
          rg.addColorStop(0, hexWithAlpha(item.colorHex, reflAlpha));
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.ellipse(this.pRefl.x, this.pRefl.y + ry * 0.25, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      this.drawNoteHead(
        ctx,
        item,
        depthFade,
        elapsed,
        glowScale,
      );
    }
    ctx.restore();
  }

  /**
   * Full casilla-width luminous HOLD ribbon with glowing side border rails,
   * animated rising chevrons, intensified held glow, and a full-width 2.5D end cap.
   */
  private drawHoldTail(
    ctx: CanvasRenderingContext2D,
    cameraRig: CameraRig,
    width: number,
    height: number,
    item: ActiveNoteRenderItem,
    layout: TrackLayout,
    elapsed: number,
    glowScale: number,
  ): void {
    const lx = layout.laneX[item.data.lane] ?? 0;
    const startZ = item.holdStarted ? HIT_LINE_Z : item.z;
    const endZ = item.tailZ;
    if (endZ >= startZ - 0.08) return;

    const clampedEndZ = Math.max(SPAWN_Z - 4, endZ);
    // Match exact start casilla width (0.43 * noteScaleX)
    const ribbonHalfW = 0.43 * layout.noteScaleX;

    if (
      !cameraRig.projectPointInto(lx - ribbonHalfW, 0.13, clampedEndZ, width, height, this.pTL) ||
      !cameraRig.projectPointInto(lx + ribbonHalfW, 0.13, clampedEndZ, width, height, this.pTR) ||
      !cameraRig.projectPointInto(lx - ribbonHalfW, 0.13, startZ, width, height, this.pBL) ||
      !cameraRig.projectPointInto(lx + ribbonHalfW, 0.13, startZ, width, height, this.pBR)
    ) {
      return;
    }

    const activeBoost = item.holdHeldNow ? 1.24 : 0.92;
    const pulse = 0.84 + 0.16 * Math.sin(elapsed * 12);
    const alpha = clamp(item.opacity * 0.84 * activeBoost * pulse, 0.25, 0.96);
    const secColor = item.secondaryHex || item.colorHex;

    // 1. Subtle outer glow skirt when held or approaching hit line
    const rimExpand = item.holdHeldNow ? 5 : 2.5;
    ctx.fillStyle = hexWithAlpha(item.colorHex, clamp(alpha * (item.holdHeldNow ? 0.34 : 0.18) * glowScale, 0.08, 0.45));
    ctx.beginPath();
    ctx.moveTo(this.pTL.x - rimExpand * 0.4, this.pTL.y);
    ctx.lineTo(this.pTR.x + rimExpand * 0.4, this.pTR.y);
    ctx.lineTo(this.pBR.x + rimExpand, this.pBR.y);
    ctx.lineTo(this.pBL.x - rimExpand, this.pBL.y);
    ctx.closePath();
    ctx.fill();

    // 2. Main full-width gradient body
    const grad = ctx.createLinearGradient(0, this.pTL.y, 0, this.pBL.y);
    grad.addColorStop(0, hexWithAlpha(secColor, alpha * 0.72));
    grad.addColorStop(0.55, hexWithAlpha(item.colorHex, alpha * 0.82));
    grad.addColorStop(1, hexWithAlpha(item.colorHex, alpha * 0.95));

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(this.pTL.x, this.pTL.y);
    ctx.lineTo(this.pTR.x, this.pTR.y);
    ctx.lineTo(this.pBR.x, this.pBR.y);
    ctx.lineTo(this.pBL.x, this.pBL.y);
    ctx.closePath();
    ctx.fill();

    // 3. Bright luminous inner core band
    const inFactor = 0.36;
    const inTLx = this.pTL.x + (this.pTR.x - this.pTL.x) * inFactor;
    const inTRx = this.pTR.x - (this.pTR.x - this.pTL.x) * inFactor;
    const inBLx = this.pBL.x + (this.pBR.x - this.pBL.x) * inFactor;
    const inBRx = this.pBR.x - (this.pBR.x - this.pBL.x) * inFactor;
    ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * (item.holdHeldNow ? 0.42 : 0.24)).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(inTLx, this.pTL.y);
    ctx.lineTo(inTRx, this.pTR.y);
    ctx.lineTo(inBRx, this.pBR.y);
    ctx.lineTo(inBLx, this.pBL.y);
    ctx.closePath();
    ctx.fill();

    // 4. Animated rising energy chevrons inside the Hold ribbon
    const totalLenZ = startZ - clampedEndZ;
    if (totalLenZ > 0.65) {
      const spacingZ = 1.65;
      const scrollOff = (elapsed * 5.2) % spacingZ;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * (item.holdHeldNow ? 0.85 : 0.52)).toFixed(3)})`;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let cz = startZ - 0.55 - scrollOff; cz > clampedEndZ + 0.45; cz -= spacingZ) {
        if (
          cameraRig.projectPointInto(lx - ribbonHalfW * 0.56, 0.145, cz + 0.18, width, height, this.pA) &&
          cameraRig.projectPointInto(lx, 0.145, cz - 0.22, width, height, this.pRefl) &&
          cameraRig.projectPointInto(lx + ribbonHalfW * 0.56, 0.145, cz + 0.18, width, height, this.pB)
        ) {
          ctx.lineWidth = Math.max(1.5, this.pRefl.scale * 0.042);
          ctx.beginPath();
          ctx.moveTo(this.pA.x, this.pA.y);
          ctx.lineTo(this.pRefl.x, this.pRefl.y);
          ctx.lineTo(this.pB.x, this.pB.y);
          ctx.stroke();
        }
      }
    }

    // 5. Crisp left & right outer neon border rails
    const railCol = item.holdHeldNow
      ? `rgba(255, 255, 255, ${clamp(alpha * 0.96, 0.5, 1).toFixed(3)})`
      : `rgba(240, 249, 255, ${clamp(alpha * 0.82, 0.4, 0.92).toFixed(3)})`;
    ctx.strokeStyle = railCol;
    ctx.lineWidth = item.holdHeldNow ? 2.6 : 1.9;
    ctx.beginPath();
    ctx.moveTo(this.pBL.x, this.pBL.y);
    ctx.lineTo(this.pTL.x, this.pTL.y);
    ctx.moveTo(this.pBR.x, this.pBR.y);
    ctx.lineTo(this.pTR.x, this.pTR.y);
    ctx.stroke();

    // 6. Full-width 2.5D beveled End-Cap tile at clampedEndZ
    const capDepth = 0.24;
    if (
      cameraRig.projectPointInto(lx - ribbonHalfW, 0.15, clampedEndZ - capDepth, width, height, this.pCapTL) &&
      cameraRig.projectPointInto(lx + ribbonHalfW, 0.15, clampedEndZ - capDepth, width, height, this.pCapTR)
    ) {
      const capH = Math.max(3, Math.abs(this.pTL.y - this.pCapTL.y));
      ctx.fillStyle = hexWithAlpha(secColor, clamp(alpha * 0.98, 0.4, 1));
      ctx.beginPath();
      ctx.moveTo(this.pCapTL.x, this.pCapTL.y);
      ctx.lineTo(this.pCapTR.x, this.pCapTR.y);
      ctx.lineTo(this.pTR.x, this.pTR.y);
      ctx.lineTo(this.pTL.x, this.pTL.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(255,255,255,${clamp(alpha * 0.92, 0.45, 1).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.4, capH * 0.18);
      ctx.stroke();
    }
  }

  /**
   * Seamless full casilla-width continuous multi-turn SLIDE path.
   * Connects every vertex cleanly from start to finish with zero gaps at bends,
   * continuous outer neon rails, directional chevrons, bend joint markers,
   * and a full-width beveled end tile.
   */
  private drawSlideRibbon(
    ctx: CanvasRenderingContext2D,
    cameraRig: CameraRig,
    width: number,
    height: number,
    item: ActiveNoteRenderItem,
    layout: TrackLayout,
    currentTime: number,
    noteSpeed: number,
    elapsed: number,
    glowScale: number,
  ): void {
    const path = item.data.slidePath;
    if (!path || path.length < 2) return;

    const totalDur = item.data.durationSec ?? path[path.length - 1].timeOffset;
    if (totalDur <= 0.02) return;

    // Sample enough points for silky curves and corners within pre-allocated buffers (max 79)
    const steps = Math.min(72, Math.max(16, (path.length - 1) * 14));
    const halfW = 0.41 * layout.noteScaleX;
    const pulse = 0.85 + 0.15 * Math.sin(elapsed * 10);
    const alpha = clamp(item.opacity * (item.slideActive ? 0.96 : 0.84) * pulse, 0.24, 0.98);
    const secColor = item.secondaryHex || '#38bdf8';

    const sampleLaneAt = (tOff: number): number => {
      for (let k = 0; k < path.length - 1; k++) {
        const a = path[k];
        const b = path[k + 1];
        if (tOff >= a.timeOffset && tOff <= b.timeOffset) {
          const span = Math.max(0.001, b.timeOffset - a.timeOffset);
          const u = clamp((tOff - a.timeOffset) / span, 0, 1);
          const smoothU = u * u * (3 - 2 * u);
          return a.lane + (b.lane - a.lane) * smoothU;
        }
      }
      return path[path.length - 1].lane;
    };

    const getWorldXForLaneFloat = (laneF: number): number => {
      const base = layout.laneX[0] ?? 0;
      return base + laneF * layout.laneStep;
    };

    // If active, trim already-consumed tail behind HIT_LINE_Z so path cleanly feeds into the hit line
    const startFrac = item.slideActive
      ? clamp((currentTime - item.data.time) / totalDur, 0, 0.98)
      : 0;

    let count = 0;
    for (let s = 0; s <= steps; s++) {
      const f = startFrac + (1 - startFrac) * (s / steps);
      const tOff = f * totalDur;
      const tAbs = item.data.time + tOff;
      const z = HIT_LINE_Z - (tAbs - currentTime) * noteSpeed;

      if (z < SPAWN_Z - 4 || z > 4.6) {
        if (count > 0) break;
        continue;
      }

      const x = getWorldXForLaneFloat(sampleLaneAt(tOff));
      if (
        cameraRig.projectPointInto(x - halfW, 0.13, z, width, height, this.pA) &&
        cameraRig.projectPointInto(x + halfW, 0.13, z, width, height, this.pB) &&
        cameraRig.projectPointInto(x, 0.145, z, width, height, this.pRefl)
      ) {
        this.slideLX[count] = this.pA.x;
        this.slideLY[count] = this.pA.y;
        this.slideRX[count] = this.pB.x;
        this.slideRY[count] = this.pB.y;
        this.slideCX[count] = this.pRefl.x;
        this.slideCY[count] = this.pRefl.y;
        this.slideScale[count] = this.pRefl.scale;
        this.slideValid[count] = true;
        count++;
      }
    }

    if (count < 2) return;

    // 1. Single closed continuous polygon ribbon (zero cracks/gaps at bends!)
    const first = 0;
    const last = count - 1;
    const ribGrad = ctx.createLinearGradient(
      this.slideCX[last],
      this.slideCY[last],
      this.slideCX[first],
      this.slideCY[first],
    );
    ribGrad.addColorStop(0, hexWithAlpha(secColor, alpha * 0.78));
    ribGrad.addColorStop(0.5, hexWithAlpha(item.colorHex, alpha * 0.86));
    ribGrad.addColorStop(1, hexWithAlpha(item.colorHex, alpha * 0.96));

    ctx.fillStyle = ribGrad;
    ctx.beginPath();
    ctx.moveTo(this.slideLX[0], this.slideLY[0]);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(this.slideLX[i], this.slideLY[i]);
    }
    for (let i = count - 1; i >= 0; i--) {
      ctx.lineTo(this.slideRX[i], this.slideRY[i]);
    }
    ctx.closePath();
    ctx.fill();

    // 2. Soft inner core strip along trajectory
    ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * (item.slideActive ? 0.36 : 0.22)).toFixed(3)})`;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, Math.abs(this.slideRX[0] - this.slideLX[0]) * 0.24);
    ctx.beginPath();
    ctx.moveTo(this.slideCX[0], this.slideCY[0]);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(this.slideCX[i], this.slideCY[i]);
    }
    ctx.stroke();

    // 3. Outer glowing neon border rails (left edge & right edge, round joints)
    ctx.strokeStyle = hexWithAlpha('#ffffff', clamp(alpha * (item.slideActive ? 0.98 : 0.85) * Math.min(1.15, glowScale), 0.45, 1));
    ctx.lineWidth = item.slideActive ? 2.6 : 2.0;
    ctx.beginPath();
    ctx.moveTo(this.slideLX[0], this.slideLY[0]);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(this.slideLX[i], this.slideLY[i]);
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(this.slideRX[0], this.slideRY[0]);
    for (let i = 1; i < count; i++) {
      ctx.lineTo(this.slideRX[i], this.slideRY[i]);
    }
    ctx.stroke();

    // 4. Animated directional flow chevrons oriented along path slope toward player/next bend
    const chevronSpacing = Math.max(3, Math.floor(count / 6));
    const phaseShift = Math.floor((elapsed * 12) % chevronSpacing);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.88).toFixed(3)})`;
    for (let idx = 2 + phaseShift; idx < count - 2; idx += chevronSpacing) {
      const dx = this.slideCX[idx - 1] - this.slideCX[idx + 1];
      const dy = this.slideCY[idx - 1] - this.slideCY[idx + 1];
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      const chevSz = clamp(Math.abs(this.slideRX[idx] - this.slideLX[idx]) * 0.25, 4, 15);
      ctx.lineWidth = Math.max(1.5, chevSz * 0.22);
      ctx.beginPath();
      ctx.moveTo(this.slideCX[idx] - ux * chevSz * 0.65 - px * chevSz, this.slideCY[idx] - uy * chevSz * 0.65 - py * chevSz);
      ctx.lineTo(this.slideCX[idx] + ux * chevSz * 0.55, this.slideCY[idx] + uy * chevSz * 0.55);
      ctx.lineTo(this.slideCX[idx] - ux * chevSz * 0.65 + px * chevSz, this.slideCY[idx] - uy * chevSz * 0.65 + py * chevSz);
      ctx.stroke();
    }

    // 5. Glowing turn node rings at intermediate bend waypoints + full-width beveled end cap
    for (let k = 1; k < path.length; k++) {
      const wp = path[k];
      const tAbs = item.data.time + wp.timeOffset;
      if (item.slideActive && tAbs < currentTime - 0.04) continue;
      const wz = HIT_LINE_Z - (tAbs - currentTime) * noteSpeed;
      if (wz < SPAWN_Z || wz > 4.5) continue;
      const wx = getWorldXForLaneFloat(wp.lane);

      const isEndCap = k === path.length - 1;
      if (isEndCap) {
        const capD = 0.26;
        if (
          cameraRig.projectPointInto(wx - halfW, 0.15, wz - capD, width, height, this.pTL) &&
          cameraRig.projectPointInto(wx + halfW, 0.15, wz - capD, width, height, this.pTR) &&
          cameraRig.projectPointInto(wx - halfW, 0.15, wz + capD, width, height, this.pBL) &&
          cameraRig.projectPointInto(wx + halfW, 0.15, wz + capD, width, height, this.pBR)
        ) {
          ctx.fillStyle = hexWithAlpha(secColor, clamp(alpha * 0.98, 0.5, 1));
          ctx.beginPath();
          ctx.moveTo(this.pTL.x, this.pTL.y);
          ctx.lineTo(this.pTR.x, this.pTR.y);
          ctx.lineTo(this.pBR.x, this.pBR.y);
          ctx.lineTo(this.pBL.x, this.pBL.y);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else if (cameraRig.projectPointInto(wx, 0.16, wz, width, height, this.pA)) {
        const rx = Math.max(5, this.pA.scale * 0.2 * layout.noteScaleX);
        const ry = Math.max(3, rx * 0.48);
        ctx.fillStyle = hexWithAlpha(item.colorHex, alpha * 0.65);
        ctx.beginPath();
        ctx.ellipse(this.pA.x, this.pA.y, rx * 1.35, ry * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(this.pA.x, this.pA.y, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawNoteHead(
    ctx: CanvasRenderingContext2D,
    item: ActiveNoteRenderItem,
    alpha: number,
    elapsed: number,
    glowScale: number,
  ): void {
    const cx = this.pHead.x;
    const cy = this.pHead.y;
    const topW = Math.max(8, this.pTR.x - this.pTL.x);
    const botW = Math.max(10, this.pBR.x - this.pBL.x);
    const hPx = Math.max(4.5, Math.abs(this.pBL.y - this.pTL.y));
    const depthThickness = clamp(hPx * 0.48, 3, 13);

    const n = item.data;
    const shape: ConcreteNoteShape =
      n.customCasillaShape === 'circle'
        ? 'disc'
        : n.customCasillaShape === 'triangle'
          ? 'prism'
          : n.customCasillaShape === 'diamond'
            ? 'diamond'
            : n.customCasillaShape === 'square'
              ? 'square'
              : item.shape;

    const prox = item.proximityBoost;
    const primary = item.colorHex;
    const secondary = item.secondaryHex || primary;
    const comboMode = n.customColorComboMode;

    // Resolve fill style (solid, gradient, split, alternating, or vibrant depth sheen)
    let fillStyle: string | CanvasGradient;
    if (comboMode === 'gradient' && secondary !== primary) {
      const grad = ctx.createLinearGradient(this.pBL.x, cy, this.pBR.x, cy);
      grad.addColorStop(0, hexWithAlpha(primary, alpha));
      grad.addColorStop(1, hexWithAlpha(secondary, alpha));
      fillStyle = grad;
    } else if (comboMode === 'split' && secondary !== primary) {
      const grad = ctx.createLinearGradient(this.pBL.x, cy, this.pBR.x, cy);
      grad.addColorStop(0, hexWithAlpha(primary, alpha));
      grad.addColorStop(0.49, hexWithAlpha(primary, alpha));
      grad.addColorStop(0.51, hexWithAlpha(secondary, alpha));
      grad.addColorStop(1, hexWithAlpha(secondary, alpha));
      fillStyle = grad;
    } else if (comboMode === 'alternating' && secondary !== primary) {
      const useSec = Math.floor(elapsed * 4) % 2 === 1;
      fillStyle = hexWithAlpha(useSec ? secondary : primary, alpha);
    } else {
      const grad = ctx.createLinearGradient(cx, this.pTL.y, cx, this.pBL.y);
      grad.addColorStop(0, hexWithAlpha(primary, clamp(alpha * 0.98, 0.2, 1)));
      grad.addColorStop(1, hexWithAlpha(secondary !== primary ? secondary : primary, clamp(alpha * 0.88, 0.2, 1)));
      fillStyle = grad;
    }

    // Approach luminous outer halo (stronger on kick/drop/proximity)
    const haloIntensity =
      n.musicalRole === 'kick' || n.musicalRole === 'drop'
        ? 0.34 + prox * 0.26
        : 0.14 + prox * 0.24;
    if (haloIntensity > 0.12 && glowScale > 0.3) {
      const haloRx = botW * (0.64 + prox * 0.16);
      const haloRy = hPx * (0.85 + prox * 0.22);
      ctx.fillStyle = hexWithAlpha(primary, clamp(alpha * haloIntensity * Math.min(1.2, glowScale), 0.04, 0.55));
      ctx.beginPath();
      ctx.ellipse(cx, cy, haloRx, haloRy, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw 2.5D extruded shape
    if (shape === 'sphere' || shape === 'disc') {
      const rx = botW * 0.44;
      const ry = shape === 'sphere' ? rx * 0.72 : Math.max(4, hPx * 0.56);
      ctx.fillStyle = hexWithAlpha(primary, alpha * 0.48);
      ctx.beginPath();
      ctx.ellipse(cx, cy + depthThickness * 0.65, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255,255,255,${(alpha * (0.76 + prox * 0.24)).toFixed(3)})`;
      ctx.lineWidth = 1.7 + prox * 0.85;
      ctx.stroke();

      ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.42).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.18, cy - ry * 0.2, rx * 0.44, ry * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === 'ring') {
      const rx = botW * 0.45;
      const ry = Math.max(4.5, hPx * 0.56);
      ctx.strokeStyle = fillStyle;
      ctx.lineWidth = Math.max(3.5, rx * 0.28);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.88).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (shape === 'diamond') {
      const rx = botW * 0.48;
      const ry = Math.max(5.5, hPx * 0.75);
      ctx.fillStyle = hexWithAlpha(primary, alpha * 0.45);
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy);
      ctx.lineTo(cx, cy + ry);
      ctx.lineTo(cx + rx, cy);
      ctx.lineTo(cx + rx, cy + depthThickness);
      ctx.lineTo(cx, cy + ry + depthThickness);
      ctx.lineTo(cx - rx, cy + depthThickness);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.lineTo(cx + rx, cy);
      ctx.lineTo(cx, cy + ry);
      ctx.lineTo(cx - rx, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.86).toFixed(3)})`;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    } else if (shape === 'prism') {
      const rx = botW * 0.45;
      const ry = Math.max(6, hPx * 0.85);
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.lineTo(cx + rx, cy + ry * 0.65);
      ctx.lineTo(cx - rx, cy + ry * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.86).toFixed(3)})`;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    } else if (shape === 'hexagon') {
      const rx = botW * 0.46;
      const ry = Math.max(5, hPx * 0.62);
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.55, cy - ry);
      ctx.lineTo(cx + rx * 0.55, cy - ry);
      ctx.lineTo(cx + rx, cy);
      ctx.lineTo(cx + rx * 0.55, cy + ry);
      ctx.lineTo(cx - rx * 0.55, cy + ry);
      ctx.lineTo(cx - rx, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.86).toFixed(3)})`;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    } else {
      // 'tile' & 'square' — Signature beveled 2.5D glowing perspective rhythm pad
      const padT = shape === 'square' ? topW * 0.42 : topW * 0.48;
      const padB = shape === 'square' ? botW * 0.42 : botW * 0.48;
      const yTop = this.pTL.y;
      const yBot = this.pBL.y;

      // Extruded front face (2.5D thickness)
      ctx.fillStyle = hexWithAlpha(primary, alpha * 0.48);
      ctx.beginPath();
      ctx.moveTo(cx - padB, yBot);
      ctx.lineTo(cx + padB, yBot);
      ctx.lineTo(cx + padB, yBot + depthThickness);
      ctx.lineTo(cx - padB, yBot + depthThickness);
      ctx.closePath();
      ctx.fill();

      // Perspective top face
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.moveTo(cx - padT, yTop);
      ctx.lineTo(cx + padT, yTop);
      ctx.lineTo(cx + padB, yBot);
      ctx.lineTo(cx - padB, yBot);
      ctx.closePath();
      ctx.fill();

      // Crisp specular white/neon rim
      ctx.strokeStyle = `rgba(255,255,255,${(alpha * (0.82 + prox * 0.18)).toFixed(3)})`;
      ctx.lineWidth = 1.7 + prox * 0.85;
      ctx.stroke();

      // Inner luminous tablet face highlight
      const inT = padT * 0.72;
      const inB = padB * 0.72;
      const inYTop = yTop + (yBot - yTop) * 0.2;
      const inYBot = yTop + (yBot - yTop) * 0.78;
      ctx.fillStyle = `rgba(255,255,255,${(alpha * (0.28 + prox * 0.18)).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx - inT, inYTop);
      ctx.lineTo(cx + inT, inYTop);
      ctx.lineTo(cx + inB, inYBot);
      ctx.lineTo(cx - inB, inYBot);
      ctx.closePath();
      ctx.fill();
    }

    // Visual badge indicator for SLIDE start casilla (sleek directional chevron mark inside head)
    if (n.kind === 'slide' && !item.slideActive) {
      const sz = clamp(botW * 0.16, 4, 11);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.94).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.6, sz * 0.24);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - sz * 0.7, cy + sz * 0.35);
      ctx.lineTo(cx, cy - sz * 0.35);
      ctx.lineTo(cx + sz * 0.7, cy + sz * 0.35);
      ctx.stroke();
    } else if (n.musicalRole === 'snare' || n.musicalRole === 'clap') {
      const r = Math.max(2.5, botW * 0.1);
      ctx.fillStyle = `rgba(255, 250, 220, ${(alpha * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.4);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r * 1.4);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
    }
  }
}
