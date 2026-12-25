import { Quaternion } from "three";
import type { Quaternion as Pose } from "./smartCube";

type Sample = { time: number; pose: Quaternion };
const degree = Math.PI / 180;
const home = new Quaternion();

// Keep about one sensor interval in hand so frames can interpolate between
// measured orientations, including when Bluetooth delivers packets unevenly.
export class CubeOrientation {
  private samples: Sample[] = [];
  private interval = 30;
  private cursor = 0;
  private target = new Quaternion();
  private furthest = 0;
  private restingPose = new Quaternion();
  private stillSince = 0;
  private correction = 0;

  reset() {
    this.samples.length = 0;
    this.interval = 30;
    this.cursor = 0;
    this.furthest = 0;
    this.restingPose.identity();
    this.stillSince = 0;
    this.correction = 0;
  }

  push(pose: Pose, time: number) {
    const measured = new Quaternion().copy(pose).normalize();
    const distance = measured.angleTo(home);
    if (this.restingPose.angleTo(measured) > 0.45 * degree) {
      if (this.correction > 0 || distance > this.restingPose.angleTo(home)) this.furthest = 0;
      this.restingPose.copy(measured);
      this.stillSince = time;
    }
    this.furthest = Math.max(this.furthest, distance);
    const previous = this.samples.at(-1);
    if (previous) {
      const gap = time - previous.time;
      if (gap < 2) {
        previous.pose.copy(measured);
        return;
      }
      if (gap < 125) {
        const weight = this.samples.length === 1 ? 1 : 0.18;
        this.interval += (gap - this.interval) * weight;
      } else {
        // After a pause, start from the last known pose, without replaying idle time.
        this.samples = [{ pose: previous.pose, time: time - this.interval }];
      }
    }
    this.samples.push({ time, pose: measured });
    if (this.samples.length > 32) this.samples.shift();
  }

  update(current: Quaternion, now: number, elapsed: number, reduced: boolean) {
    const latest = this.samples.at(-1);
    if (!latest) return false;
    const delay = Math.min(85, this.interval + 4);
    this.cursor = Math.max(this.cursor, now - delay);
    while (this.samples.length > 2 && this.samples[1].time <= this.cursor) this.samples.shift();
    const [start, end] = this.samples;
    this.target.copy(start.pose);
    if (end) {
      const fraction = (this.cursor - start.time) / (end.time - start.time);
      this.target.slerp(end.pose, Math.max(0, Math.min(1, fraction)));
    }
    // Only correct a small residual after a return. An outward tilt is intentional.
    const distance = latest.pose.angleTo(home);
    const returning = distance <= 3 * degree && this.furthest - distance >= 1.5 * degree;
    const settling = returning && now - this.stillSince < 110;
    const align = returning && !settling;
    if (reduced) this.target.copy(latest.pose);
    const step = reduced ? 1 : Math.min(1, elapsed / (align ? 115 : 45));
    this.correction = Math.max(0, Math.min(1, this.correction + (align ? step : -step)));
    this.target.slerp(home, this.correction);
    if (reduced) current.copy(this.target);
    else current.slerp(this.target, 1 - Math.exp(-elapsed / 14));
    if (settling || (this.correction > 0 && this.correction < 1)) return true;
    if ((!reduced && this.cursor < latest.time) || current.angleTo(this.target) > 0.0005) return true;
    current.copy(this.target);
    return false;
  }
}

// Sample by solve time, including when seeking backward or changing speed.
// A symmetric window softens changes in angular velocity without delaying playback.
export class ReplayOrientation {
  private index = 0;
  private next = new Quaternion();
  private left = new Quaternion();
  private right = new Quaternion();

  constructor(private samples: import("./smartLogic").PoseSample[]) {}

  private at(time: number, result: Quaternion, reduced = false) {
    const samples = this.samples;
    while (this.index > 0 && samples[this.index].ms > time) this.index--;
    while (this.index + 1 < samples.length && samples[this.index + 1].ms <= time) this.index++;
    const before = samples[this.index],
      after = samples[this.index + 1];
    if (!before) return result.identity();
    result.copy(before.pose).normalize();
    if (!reduced && after && time > before.ms) {
      result.slerp(this.next.copy(after.pose).normalize(), (time - before.ms) / (after.ms - before.ms));
    }
    return result;
  }

  sample(time: number, result: Quaternion, reduced = false) {
    this.at(time, result, reduced);
    if (reduced || this.samples.length < 3) return;
    const radius = Math.min(30, time - this.samples[0].ms, this.samples.at(-1)!.ms - time);
    if (radius <= 0) return;
    this.at(time - radius, this.left);
    this.at(time + radius, this.right);
    result.slerp(this.left.slerp(this.right, 0.5), 0.5);
  }
}
