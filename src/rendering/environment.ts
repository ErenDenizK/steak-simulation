import * as THREE from 'three';

/** Renders a simple room with a four-pane window into an environment map for reflections. */
export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x2b3230);
  const addPanel = (
    [width, height]: [number, number],
    color: number,
    position: [number, number, number],
    intensity: number,
  ): void => {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      }),
    );
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };

  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      addPanel([2.6, 2.6], 0xf3f7ff, [-5 + a * 1.45, 6 + b * 1.45, -6], 7);
    }
  }
  addPanel([7, 3], 0xfff1df, [7, 4, 4], 1.5);
  addPanel([14, 14], 0xffeede, [0, 11, 0], 0.3);
  addPanel([7, 3.5], 0xffffff, [-2, 4, 9], 0.9);
  addPanel([30, 30], 0x54665c, [0, -4, 0], 0.5);

  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(room, 0.02);
  generator.dispose();
  return texture;
}
