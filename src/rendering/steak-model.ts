import * as THREE from 'three';
import { lerp } from '../simulation/math.ts';
import type { Steak } from '../simulation/steak.ts';
import type { SurfaceMap } from '../simulation/surface-map.ts';
import { SCENE_UNITS_PER_METER } from './layout.ts';
import { createShapeTexture, createSteakGeometry } from './steak-geometry.ts';
import { SteakPiece } from './steak-piece.ts';
import { SteakTextures } from './steak-textures.ts';

const HIT_BOX_HEIGHT = 0.5;

/** The steak on screen: one piece while cooking, two halves after the cut. */
export class SteakModel extends THREE.Group {
  /** Relief, edge distance, and fat of the steak. The fat film reads the outline from it. */
  readonly shapeTexture: THREE.DataTexture;
  /** Invisible box that makes the steak easier to grab. */
  readonly hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, HIT_BOX_HEIGHT, 1.12),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  /** The left half after the cut, and the whole steak before it. */
  readonly main: SteakPiece;
  textures: SteakTextures;

  private readonly rightHalf: SteakPiece;
  private readonly mainPivot = new THREE.Group();
  private readonly rightPivot = new THREE.Group();

  constructor(steak: Steak, surfaces: readonly [SurfaceMap, SurfaceMap]) {
    super();
    this.shapeTexture = createShapeTexture(steak.lengthMeters, steak.widthMeters);
    const geometry = createSteakGeometry();
    this.main = new SteakPiece(geometry, this.shapeTexture);
    this.rightHalf = new SteakPiece(geometry, this.shapeTexture);
    this.mainPivot.add(this.main);
    this.rightPivot.add(this.rightHalf);
    this.add(this.mainPivot, this.rightPivot, this.hitBox);
    this.textures = new SteakTextures(steak, surfaces);
    this.show(steak);
  }

  /** Shows a new, uncut steak. */
  load(steak: Steak, surfaces: readonly [SurfaceMap, SurfaceMap]): void {
    this.textures.dispose();
    this.textures = new SteakTextures(steak, surfaces);
    this.show(steak);
  }

  /** Previews a thickness before the new steak is made. */
  setThickness(meters: number): void {
    this.main.setThickness(meters);
  }

  /** Fits the hit box to the thickness, but keeps it thick enough to grab. */
  fitHitBox(thicknessMeters: number): void {
    this.hitBox.scale.y = Math.max(0.6, (thicknessMeters * SCENE_UNITS_PER_METER) / HIT_BOX_HEIGHT);
  }

  /** Turns the steak around its long axis (`flip`) and tilts it sideways (`sway`), in radians. */
  setRotation(flip: number, sway: number): void {
    this.main.rotation.x = flip;
    this.rightHalf.rotation.x = flip;
    this.main.rotation.z = sway;
  }

  /** Opens the two halves like a book, from 0 (closed) to 1. */
  openHalves(cutX: number, openness: number): void {
    this.rightPivot.visible = true;
    this.main.cut('x', 1, cutX);
    this.rightHalf.cut('x', -1, cutX);
    for (const piece of [this.main, this.rightHalf]) {
      piece.setHeatView(0);
      piece.position.x = -cutX;
    }
    const angle = 1.36 * openness;
    this.mainPivot.rotation.y = -angle;
    this.rightPivot.rotation.y = angle;
    this.mainPivot.position.set(lerp(cutX, -0.53, openness), 0, 0.46 * openness);
    this.rightPivot.position.set(lerp(cutX, 0.53, openness), 0, 0.46 * openness);
  }

  /** Objects that are hidden at first, to compile their shaders ahead of time. */
  get hiddenParts(): THREE.Object3D[] {
    return [this.rightPivot, this.main.cutFace, this.rightHalf.cutFace];
  }

  private show(steak: Steak): void {
    for (const piece of [this.main, this.rightHalf]) {
      const { uniforms } = piece;
      uniforms.uBottomFace.value = this.textures.faces[0];
      uniforms.uTopFace.value = this.textures.faces[1];
      uniforms.uVolume.value = this.textures.volume;
      uniforms.uGrading.value = Math.max(0.01, steak.layerGrading);
      uniforms.uSize.value
        .set(steak.lengthMeters, steak.widthMeters)
        .multiplyScalar(SCENE_UNITS_PER_METER);
      piece.setThickness(steak.thicknessMeters);
      piece.clearCut();
      piece.position.x = 0;
    }
    this.rightPivot.visible = false;
    for (const pivot of [this.mainPivot, this.rightPivot]) {
      pivot.position.set(0, 0, 0);
      pivot.rotation.set(0, 0, 0);
    }
    this.scale.setScalar(1);
  }
}
