const definitions = Object.freeze({
  squat: { ready: 'standing', lowering: 'descending', lowest: 'bottom', rising: 'ascending', descending: 150, bottom: 100, risingAngle: 112, finish: 160 },
  'push-up': { ready: 'up', lowering: 'descending', lowest: 'bottom', rising: 'ascending', descending: 145, bottom: 90, risingAngle: 102, finish: 155 },
  'bicep-curl': { ready: 'extended', lowering: 'curling', lowest: 'contracted', rising: 'returning', descending: 140, bottom: 55, risingAngle: 75, finish: 150 },
});

export class RepCounter {
  constructor(exercise) {
    if (!definitions[exercise]) throw new TypeError('Unsupported exercise state machine.');
    this.exercise = exercise;
    this.definition = definitions[exercise];
    this.reset();
  }

  reset() {
    this.repetitions = 0;
    this.state = 'tracking-lost';
    this.initialized = false;
    this.lastAngle = null;
  }

  loseTracking() {
    this.state = 'tracking-lost';
    this.initialized = false;
    this.lastAngle = null;
  }

  update(angle) {
    if (!Number.isFinite(angle) || angle < 0 || angle > 180) {
      this.loseTracking();
      return this.snapshot();
    }
    const d = this.definition;
    if (!this.initialized) {
      this.initialized = true;
      this.state = angle >= d.finish ? d.ready : 'awaiting-start-position';
      this.lastAngle = angle;
      return this.snapshot();
    }

    const angleDecreasing = this.lastAngle === null || angle < this.lastAngle;
    const angleIncreasing = this.lastAngle === null || angle > this.lastAngle;
    if (this.state === 'awaiting-start-position' && angle >= d.finish) this.state = d.ready;
    else if (this.state === d.ready && angle < d.descending && angleDecreasing) this.state = d.lowering;
    else if (this.state === d.lowering) {
      if (angle <= d.bottom) this.state = d.lowest;
      else if (angle >= d.finish) this.state = d.ready; // Aborted partial movement is not a repetition.
    } else if (this.state === d.lowest && angle > d.risingAngle && angleIncreasing) this.state = d.rising;
    else if (this.state === d.rising) {
      if (angle >= d.finish) { this.repetitions += 1; this.state = d.ready; }
      else if (angle <= d.bottom) this.state = d.lowest;
    }
    this.lastAngle = angle;
    return this.snapshot();
  }

  snapshot() { return { repetitions: this.repetitions, state: this.state }; }
}
