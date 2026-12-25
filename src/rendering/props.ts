import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Piece of butter that drops into the pan. */
export function createButterPiece(): THREE.Mesh {
  const piece = new THREE.Mesh(
    new RoundedBoxGeometry(0.4, 0.2, 0.3, 5, 0.035),
    new THREE.MeshPhysicalMaterial({
      color: 0xf2cf6b,
      roughness: 0.38,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
      sheen: 0.3,
    }),
  );
  piece.castShadow = true;
  piece.receiveShadow = true;
  piece.visible = false;
  return piece;
}

/** Chef's knife for the cut. */
export function createKnife(): THREE.Group {
  const outline = new THREE.Shape();
  outline.moveTo(-1.5, 0.08);
  outline.quadraticCurveTo(-1.2, -0.1, -0.6, -0.14);
  outline.lineTo(0.9, -0.14);
  outline.lineTo(0.9, 0.22);
  outline.lineTo(-0.7, 0.22);
  outline.quadraticCurveTo(-1.2, 0.2, -1.5, 0.08);
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, {
      depth: 0.016,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.006,
      bevelSegments: 2,
    }),
    new THREE.MeshStandardMaterial({ color: 0xd9dcda, roughness: 0.22, metalness: 1 }),
  );
  blade.position.z = -0.008;
  const handle = new THREE.Mesh(
    new RoundedBoxGeometry(1.15, 0.24, 0.13, 4, 0.05),
    new THREE.MeshPhysicalMaterial({ color: 0x20262a, roughness: 0.4, clearcoat: 0.4 }),
  );
  handle.position.set(1.42, 0.09, 0);

  const knife = new THREE.Group();
  knife.add(blade, handle);
  knife.traverse((object) => {
    object.castShadow = true;
  });
  knife.visible = false;
  return knife;
}
