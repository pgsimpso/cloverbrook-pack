import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Custom HD-2D Diorama Post-Processing Shader:
 * - Miniature tilt-shift vertical depth blur (softly blurs far top & near bottom edges)
 * - Storybook warm sunlight / twilight color grading
 * - Subtle cozy vignette
 */
const HD2DGradeTiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uBlurAmount: { value: 0.0 },
    uFocusY: { value: 0.48 },
    uFocusWidth: { value: 0.34 },
    uTint: { value: new THREE.Color(1.04, 1.02, 0.97) },
    uVignette: { value: 0.14 },
    uSaturation: { value: 1.24 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uBlurAmount;
    uniform float uFocusY;
    uniform float uFocusWidth;
    uniform vec3 uTint;
    uniform float uVignette;
    uniform float uSaturation;
    varying vec2 vUv;

    void main() {
      float distFromFocus = max(0.0, abs(vUv.y - uFocusY) - uFocusWidth);
      float blur = smoothstep(0.0, 0.36, distFromFocus) * uBlurAmount;

      vec4 col;
      if (blur > 0.0001) {
        vec2 aspect = vec2(uResolution.y / uResolution.x, 1.0);
        vec4 sum = texture2D(tDiffuse, vUv) * 0.24;
        sum += texture2D(tDiffuse, vUv + vec2(0.0,  blur) * aspect) * 0.12;
        sum += texture2D(tDiffuse, vUv + vec2(0.0, -blur) * aspect) * 0.12;
        sum += texture2D(tDiffuse, vUv + vec2( blur, 0.0) * aspect) * 0.10;
        sum += texture2D(tDiffuse, vUv + vec2(-blur, 0.0) * aspect) * 0.10;
        sum += texture2D(tDiffuse, vUv + vec2( blur * 0.8,  blur * 0.8) * aspect) * 0.08;
        sum += texture2D(tDiffuse, vUv + vec2(-blur * 0.8,  blur * 0.8) * aspect) * 0.08;
        sum += texture2D(tDiffuse, vUv + vec2( blur * 0.8, -blur * 0.8) * aspect) * 0.08;
        sum += texture2D(tDiffuse, vUv + vec2(-blur * 0.8, -blur * 0.8) * aspect) * 0.08;
        col = sum;
      } else {
        col = texture2D(tDiffuse, vUv);
      }

      // Warm storybook saturation & tint
      float luma = dot(col.rgb, vec3(0.299, 0.587, 0.114));
      col.rgb = mix(vec3(luma), col.rgb, uSaturation);
      col.rgb *= uTint;

      // Gentle storybook vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.1;
      col.rgb *= clamp(vig, 0.65, 1.0);

      gl_FragColor = col;
    }
  `
};

export type GraphicsQuality = 'high' | 'performance';

const GRAPHICS_QUALITY_KEY = 'cloverbrook_graphics_quality';

export function getStoredGraphicsQuality(): GraphicsQuality {
  try {
    return localStorage.getItem(GRAPHICS_QUALITY_KEY) === 'performance' ? 'performance' : 'high';
  } catch {
    return 'high';
  }
}

export function setStoredGraphicsQuality(quality: GraphicsQuality): void {
  try {
    localStorage.setItem(GRAPHICS_QUALITY_KEY, quality);
  } catch {
    // ignore storage errors
  }
}

export interface HD2DComposerHandle {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  resize: (width: number, height: number) => void;
  setQuality: (quality: GraphicsQuality) => void;
  setMood: (opts: {
    bloomStrength: number;
    blurAmount: number;
    tint: THREE.Color;
    vignette: number;
    saturation: number;
  }) => void;
}

export function createHD2DComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): HD2DComposerHandle {
  const size = new THREE.Vector2();
  renderer.getSize(size);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(size.x, size.y),
    0.26, // warm cozy lantern & window glow without washing out pixel art
    0.55, // radius
    0.86  // high threshold so only glowing windows, lanterns, hearth fire & sparkles bloom
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(HD2DGradeTiltShiftShader);
  gradePass.uniforms.uResolution.value.set(size.x, size.y);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let isPerformanceMode = false;

  return {
    composer,
    bloomPass,
    gradePass,
    resize(width: number, height: number) {
      composer.setSize(width, height);
      bloomPass.resolution.set(width, height);
      gradePass.uniforms.uResolution.value.set(width, height);
    },
    setQuality(quality: GraphicsQuality) {
      isPerformanceMode = quality === 'performance';
      bloomPass.enabled = !isPerformanceMode;
      if (isPerformanceMode) {
        bloomPass.strength = 0;
        gradePass.uniforms.uBlurAmount.value = 0;
      }
    },
    setMood({ bloomStrength, blurAmount, tint, vignette, saturation }) {
      if (isPerformanceMode) {
        bloomPass.enabled = false;
        bloomPass.strength = 0;
        gradePass.uniforms.uBlurAmount.value = 0;
      } else {
        bloomPass.enabled = true;
        bloomPass.strength = bloomStrength;
        gradePass.uniforms.uBlurAmount.value = blurAmount;
      }
      gradePass.uniforms.uTint.value.copy(tint);
      gradePass.uniforms.uVignette.value = vignette;
      gradePass.uniforms.uSaturation.value = saturation;
    }
  };
}
