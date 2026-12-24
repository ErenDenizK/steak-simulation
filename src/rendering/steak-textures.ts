import * as THREE from 'three';
import type { Face } from '../simulation/steak-shape.ts';
import type { Steak } from '../simulation/steak.ts';
import type { SurfaceMap } from '../simulation/surface-map.ts';

/** Copies the state of the heat model into textures for the steak shaders. */
export class SteakTextures {
  /** Per heat cell: current temperature, peak temperature, and moisture. */
  readonly volume: THREE.Data3DTexture;
  /** Per point on the bottom and top face: browning, dryness, charring, and butter film. */
  readonly faces: readonly [THREE.DataTexture, THREE.DataTexture];

  private readonly steak: Steak;
  private readonly surfaces: readonly [SurfaceMap, SurfaceMap];
  private readonly volumeData: Uint16Array<ArrayBuffer>;
  private readonly faceData: readonly [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>];

  constructor(steak: Steak, surfaces: readonly [SurfaceMap, SurfaceMap]) {
    this.steak = steak;
    this.surfaces = surfaces;

    this.volumeData = new Uint16Array(steak.cellCount * 4);
    this.volume = new THREE.Data3DTexture(
      this.volumeData,
      steak.columnsX,
      steak.columnsY,
      steak.layers,
    );
    this.volume.format = THREE.RGBAFormat;
    this.volume.type = THREE.HalfFloatType;
    this.volume.minFilter = THREE.LinearFilter;
    this.volume.magFilter = THREE.LinearFilter;
    this.volume.wrapS = THREE.ClampToEdgeWrapping;
    this.volume.wrapT = THREE.ClampToEdgeWrapping;
    this.volume.wrapR = THREE.ClampToEdgeWrapping;

    const { pointsX, pointsY } = surfaces[0];
    const createData = () => new Uint8Array(pointsX * pointsY * 4);
    const createTexture = (data: Uint8Array<ArrayBuffer>): THREE.DataTexture => {
      const texture = new THREE.DataTexture(data, pointsX, pointsY);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      return texture;
    };
    this.faceData = [createData(), createData()];
    this.faces = [createTexture(this.faceData[0]), createTexture(this.faceData[1])];
    this.update();
  }

  update(): void {
    this.updateVolume();
    this.updateFace(0);
    this.updateFace(1);
  }

  updateVolume(): void {
    const { steak, volumeData } = this;
    const { nearestColumn } = this.surfaces[0];
    const toHalf = (value: number): number => THREE.DataUtils.toHalfFloat(value);
    const one = toHalf(1);
    let offset = 0;
    for (let layer = 0; layer < steak.layers; layer++) {
      for (let column = 0; column < steak.columnCount; column++, offset += 4) {
        const source = nearestColumn[column];
        const cell = layer * steak.columnCount + source;
        volumeData[offset] = toHalf(steak.temperature[cell]);
        volumeData[offset + 1] = toHalf(steak.peakTemperature[cell]);
        volumeData[offset + 2] = toHalf(steak.water[cell] / steak.initialWater[source]);
        volumeData[offset + 3] = one;
      }
    }
    this.volume.needsUpdate = true;
  }

  updateFace(face: Face): void {
    const surface = this.surfaces[face];
    const data = this.faceData[face];
    for (const point of surface.points) {
      const offset = point * 4;
      const browning = surface.browning[point];
      // Browning has no upper limit. The shader reverses this mapping.
      data[offset] = (255 * browning) / (browning + 3);
      data[offset + 1] = 255 * surface.dryness[point];
      data[offset + 2] = 255 * Math.min(1, surface.charring[point]);
      data[offset + 3] = 255 * surface.fatCoating[point];
    }
    this.faces[face].needsUpdate = true;
  }

  dispose(): void {
    this.volume.dispose();
    this.faces.forEach((texture) => {
      texture.dispose();
    });
  }
}
