import {
  mapMotion,
  predict,
  samplesPerOrbit,
  targetTrack,
  type State,
  type Vec,
} from "../../../../packages/simulation/index";

const playerForecastPoints = (samplesPerOrbit * 11) / 4 + 1;

// Different entry and exit distances keep borderline passes in one band.
export class RangeBands {
  private mapIndex = 0;
  private zoomIndex = 0;

  map(range: number) {
    const limit = () => 75 * (5 / 3) ** this.mapIndex;
    while (range > limit()) this.mapIndex++;
    while (this.mapIndex > 0 && range < limit() / 2) this.mapIndex--;
    return limit();
  }

  camera(range: number) {
    const boundaries = [19, 34, 59, 95];
    const zoom = [0.35, 0.65, 1.1, 1.9, 3.2];
    while (
      this.zoomIndex < boundaries.length &&
      range > boundaries[this.zoomIndex] * 1.1
    )
      this.zoomIndex++;
    while (this.zoomIndex > 0 && range < boundaries[this.zoomIndex - 1])
      this.zoomIndex--;
    return zoom[this.zoomIndex];
  }
}

export class FlightPlot {
  private burn = 0;
  private evasion = 0;
  private playerPath: Vec[] = [];
  private targetPath: Vec[] = [];
  private center: Vec = [0, 0, 0];
  readonly bands = new RangeBands();

  sample(s: State, range: number) {
    if (this.burn !== s.lastBurnTick) {
      this.playerPath = predict(s);
      // Avoid painting over the same closed loop until its dashes look solid.
      const first = this.playerPath[0],
        afterOrbit = this.playerPath[samplesPerOrbit];
      if (
        afterOrbit &&
        afterOrbit.every((v, i) => Math.abs(v - first[i]) < 1e-6)
      )
        this.playerPath.length = samplesPerOrbit + 1;
      else if (this.playerPath.length > playerForecastPoints)
        this.playerPath.length = playerForecastPoints;
      this.burn = s.lastBurnTick;
    }
    if (this.evasion !== s.evasionTick) {
      this.targetPath = targetTrack(s);
      this.evasion = s.evasionTick;
      this.center = [0, 0, 0];
    }
    const motion = mapMotion(s);
    const limit = this.bands.map(range);
    // A long evasion may leave the viewport. Move the chart origin in
    // discrete steps only when a satellite needs the extra room.
    const distance = (point: Vec) =>
      Math.hypot(
        point[0] - this.center[0],
        point[1] - this.center[1],
        point[2] - this.center[2],
      );
    if (
      distance(motion.target) > limit * 0.48 ||
      distance(motion.player) > limit * 1.08
    )
      this.center = motion.target;
    return {
      ...motion,
      limit,
      center: this.center,
      playerPath: this.playerPath,
      targetPath: this.targetPath,
    };
  }
}
export type Plot = ReturnType<FlightPlot["sample"]>;
