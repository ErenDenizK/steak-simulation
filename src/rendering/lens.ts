import * as THREE from 'three';

const VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <packing>
uniform sampler2D uColor, uDepth;
uniform vec2 uPixel;
uniform float uNear, uFar, uFocusFar, uBlurRange, uMaxBlur;
varying vec2 vUv;

float distanceAt(vec2 uv) {
  return -perspectiveDepthToViewZ(texture2D(uDepth, uv).r, uNear, uFar);
}

// Radius of the blur in pixels. Only what lies behind the subject is out of focus.
float blurAt(vec2 uv) {
  float behind = distanceAt(uv) - uFocusFar;
  return uMaxBlur * smoothstep(0.0, 1.0, behind / uBlurRange);
}

// A tent filter hides the squares of a small mip level.
vec3 soft(float level) {
  vec2 texel = uPixel * exp2(level);
  vec3 sum = textureLod(uColor, vUv, level).rgb * 4.0;
  for (int i = 0; i < 4; i++) {
    vec2 corner = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0);
    sum += textureLod(uColor, vUv + corner * texel, level).rgb;
    vec2 side = i < 2 ? vec2(corner.y, 0.0) : vec2(0.0, corner.y);
    sum += textureLod(uColor, vUv + side * texel, level).rgb * 2.0;
  }
  return sum / 16.0;
}

void main() {
  vec3 color = textureLod(uColor, vUv, 0.0).rgb;
  // The depth has no antialiasing, so keep one pixel around everything sharp out of the blur.
  float blur = min(
    min(blurAt(vUv + vec2(uPixel.x, 0.0)), blurAt(vUv - vec2(uPixel.x, 0.0))),
    min(blurAt(vUv + vec2(0.0, uPixel.y)), blurAt(vUv - vec2(0.0, uPixel.y)))
  );
  if (blur > 0.6) {
    float turn = rand(vUv * 91.0) * PI2;
    float level = max(0.0, log2(blur * 0.1));
    float total = 1.0;
    for (int i = 0; i < 36; i++) {
      float radius = sqrt((float(i) + 0.5) / 36.0) * blur;
      float angle = float(i) * 2.399963 + turn;
      vec2 uv = vUv + vec2(cos(angle), sin(angle)) * radius * uPixel;
      // Something sharp in front must not bleed into the blur behind it.
      float weight = smoothstep(0.25, 0.7, blurAt(uv) / blur);
      color += min(textureLod(uColor, uv, level).rgb, 4.0) * weight;
      total += weight;
    }
    color /= total;
  }
  vec3 glow = soft(3.0) * 0.30 + soft(4.0) * 0.30 + soft(5.0) * 0.25 + soft(6.0) * 0.15;
  color = mix(color, min(glow, 2.5), 0.045);
  vec2 corner = vUv - 0.5;
  color *= 1.0 - 0.55 * smoothstep(0.12, 0.62, dot(corner, corner) * 1.15);
  gl_FragColor = vec4(color, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
  gl_FragColor.rgb += (rand(gl_FragCoord.xy) - 0.5) * 0.012;
}
`;

/** Draws the scene like a camera with a large lens: a soft background and a little glow. */
export class Lens {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh;
  private readonly quadCamera = new THREE.Camera();
  private readonly size = new THREE.Vector2();
  private readonly uniforms = {
    uColor: { value: null as THREE.Texture | null },
    uDepth: { value: null as THREE.Texture | null },
    uPixel: { value: new THREE.Vector2() },
    uNear: { value: 0.1 },
    uFar: { value: 60 },
    /** Distance at which things start to blur, and how much farther they are fully blurred. */
    uFocusFar: { value: 8 },
    uBlurRange: { value: 5 },
    uMaxBlur: { value: 8 },
  };

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.uniforms.uColor.value = this.target.texture;
    this.uniforms.uDepth.value = this.target.depthTexture;
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quad.frustumCulled = false;
  }

  /**
   * Draws one frame on the canvas.
   *
   * @param focusDistance - Distance from the camera to the subject.
   */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focusDistance: number): void {
    const { renderer, target, size, uniforms } = this;
    renderer.getDrawingBufferSize(size);
    if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    uniforms.uPixel.value.set(1 / size.x, 1 / size.y);
    uniforms.uNear.value = camera.near;
    uniforms.uFar.value = camera.far;
    // Closer subjects have a shallower focus.
    uniforms.uFocusFar.value = focusDistance + 0.16 * focusDistance;
    uniforms.uBlurRange.value = 0.75 * focusDistance;
    uniforms.uMaxBlur.value = (size.y * 0.085) / focusDistance ** 0.5;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.quad, this.quadCamera);
  }
}
