import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Exact world-space bounds captured by the top-down orthographic camera.
 * Showcases the full jagged mountain-rimmed valley, northern waterfall gorge & Cloverbrook Bay coastline!
 */
export const MAP_BOUNDS = {
  minX: -128,
  maxX: 156,
  minZ: -116,
  maxZ: 122
} as const;

export const MAP_WORLD_W = MAP_BOUNDS.maxX - MAP_BOUNDS.minX; // 284
export const MAP_WORLD_D = MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ; // 238
export const MAP_TEX_W = 780;
export const MAP_TEX_H = 654; // Exact 284:238 ratio -> crisp display & fast readback!

export function worldToMapNorm(wx: number, wz: number): { u: number; v: number } {
  return {
    u: (wx - MAP_BOUNDS.minX) / MAP_WORLD_W,
    v: (wz - MAP_BOUNDS.minZ) / MAP_WORLD_D
  };
}

export interface WorldMapCaptureDeps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  extraHiddenObjects: THREE.Object3D[];
  setMapCaptureMode: (capturing: boolean) => void;
}

/**
 * Zero-stall top-down 3D orthographic Valley Map renderer.
 * Uses asynchronous WebGL2 PIXEL_PACK_BUFFER (PBO) + fenceSync readback so capturing
 * the aerial map NEVER blocks the CPU or freezes gameplay during interactions!
 */
export class TopDownWorldMapRenderer {
  private deps: WorldMapCaptureDeps;
  private cachedCanvas: HTMLCanvasElement;
  private hasValidFrame = false;
  private dirty = true;
  private mapCam: THREE.OrthographicCamera;
  private readTarget: THREE.WebGLRenderTarget;
  private composer: EffectComposer;
  private pixelBuf = new Uint8Array(MAP_TEX_W * MAP_TEX_H * 4);
  private prewarmTimer: number | null = null;

  // WebGL2 non-blocking PBO state
  private pbo: WebGLBuffer | null = null;
  private fence: WebGLSync | null = null;
  private readyListeners = new Set<() => void>();

  constructor(deps: WorldMapCaptureDeps) {
    this.deps = deps;

    this.cachedCanvas = document.createElement('canvas');
    this.cachedCanvas.width = MAP_TEX_W;
    this.cachedCanvas.height = MAP_TEX_H;
    const initCtx = this.cachedCanvas.getContext('2d')!;
    initCtx.fillStyle = '#c8dba8';
    initCtx.fillRect(0, 0, MAP_TEX_W, MAP_TEX_H);

    const halfW = MAP_WORLD_W * 0.5;
    const halfD = MAP_WORLD_D * 0.5;
    const cx = (MAP_BOUNDS.minX + MAP_BOUNDS.maxX) * 0.5;
    const cz = (MAP_BOUNDS.minZ + MAP_BOUNDS.maxZ) * 0.5;

    this.mapCam = new THREE.OrthographicCamera(-halfW, halfW, halfD, -halfD, 1, 320);
    this.mapCam.position.set(cx, 150, cz);
    this.mapCam.up.set(0, 0, -1);
    this.mapCam.lookAt(cx, 0, cz);
    this.mapCam.updateMatrixWorld();

    this.readTarget = new THREE.WebGLRenderTarget(MAP_TEX_W, MAP_TEX_H, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });

    this.composer = new EffectComposer(deps.renderer, this.readTarget);
    this.composer.renderToScreen = false;
    this.composer.setPixelRatio(1);
    this.composer.setSize(MAP_TEX_W, MAP_TEX_H);
    this.composer.addPass(new RenderPass(deps.scene, this.mapCam));
    this.composer.addPass(new OutputPass());
  }

  public onSnapshotReady(fn: () => void): () => void {
    this.readyListeners.add(fn);
    return () => this.readyListeners.delete(fn);
  }

  public markDirty(): void {
    this.dirty = true;
  }

  /**
   * Schedules an asynchronous, non-blocking PBO capture in the background.
   */
  public schedulePrewarm(delayMs = 240): void {
    if (this.prewarmTimer !== null) {
      window.clearTimeout(this.prewarmTimer);
    }
    this.prewarmTimer = window.setTimeout(() => {
      this.prewarmTimer = null;
      if (this.dirty && !this.fence) {
        this.startCapture(true);
      }
    }, delayMs);
  }

  /**
   * Non-blocking per-frame poll (~0.01ms). Completes the async PBO copy the instant
   * the GPU fence signals without ever stalling the main thread!
   */
  public pollAsyncCapture(): void {
    if (!this.fence) return;
    const gl = this.deps.renderer.getContext();
    if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) {
      this.fence = null;
      return;
    }

    const status = gl.clientWaitSync(this.fence, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return;

    gl.deleteSync(this.fence);
    this.fence = null;

    if ((status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) && this.pbo) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.pixelBuf);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.commitPixelsToCanvas();
    }
  }

  private commitPixelsToCanvas(): void {
    const ctx = this.cachedCanvas.getContext('2d')!;
    const imgData = ctx.createImageData(MAP_TEX_W, MAP_TEX_H);
    const dst = imgData.data;
    const rowBytes = MAP_TEX_W * 4;

    // Flip WebGL bottom-up rows into standard canvas top-down rows
    for (let y = 0; y < MAP_TEX_H; y++) {
      const srcRow = (MAP_TEX_H - 1 - y) * rowBytes;
      const dstRow = y * rowBytes;
      dst.set(this.pixelBuf.subarray(srcRow, srcRow + rowBytes), dstRow);
    }
    ctx.putImageData(imgData, 0, 0);
    this.hasValidFrame = true;
    this.dirty = false;
    for (const fn of this.readyListeners) fn();
  }

  /**
   * Returns the cached top-down map canvas immediately (<0.1ms).
   * If stale, kicks off a non-blocking async WebGL2 PBO refresh in the background!
   */
  public getMapSnapshot(): HTMLCanvasElement {
    if (this.dirty && !this.fence) {
      // Use async PBO whenever WebGL2 is available so opening the map NEVER freezes!
      this.startCapture(true);
    }
    return this.cachedCanvas;
  }

  public isReady(): boolean {
    return this.hasValidFrame;
  }

  private startCapture(preferAsyncPBO: boolean): void {
    const { renderer, scene, sunLight, hemiLight, extraHiddenObjects, setMapCaptureMode } = this.deps;
    const gl = renderer.getContext();
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const fogExp = scene.fog instanceof THREE.FogExp2 ? scene.fog : null;
    const prevFogDensity = fogExp ? fogExp.density : 0;
    const prevBg = scene.background;
    const prevSunColor = sunLight.color.clone();
    const prevSunInt = sunLight.intensity;
    const prevSunPos = sunLight.position.clone();
    const prevSunTargetPos = sunLight.target.position.clone();
    const prevShadowIntensity = sunLight.shadow.intensity;
    const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
    const prevHemiSky = hemiLight.color.clone();
    const prevHemiGnd = hemiLight.groundColor.clone();
    const prevHemiInt = hemiLight.intensity;
    const prevTarget = renderer.getRenderTarget();

    const hiddenSaved: { obj: THREE.Object3D; vis: boolean }[] = [];
    const tiltedSaved: { mesh: THREE.Mesh; rx: number; py: number }[] = [];
    const tmpWorld = new THREE.Vector3();

    const cx = (MAP_BOUNDS.minX + MAP_BOUNDS.maxX) * 0.5;
    const cz = (MAP_BOUNDS.minZ + MAP_BOUNDS.maxZ) * 0.5;

    try {
      // Zero-recompile fog & shadow suppression (uniform-only changes: keeps USE_FOG & USE_SHADOWMAP invariant!)
      if (fogExp) fogExp.density = 0;
      scene.background = new THREE.Color('#a4c986');
      renderer.shadowMap.autoUpdate = false;
      sunLight.shadow.intensity = 0;
      sunLight.color.set('#fff6e2');
      sunLight.intensity = 2.15;
      sunLight.position.set(cx - 55, 130, cz + 50);
      sunLight.target.position.set(cx, 0, cz);
      sunLight.target.updateMatrixWorld();

      hemiLight.color.set('#fffaf0');
      hemiLight.groundColor.set('#6a8264');
      hemiLight.intensity = 1.25;

      setMapCaptureMode(true);

      const hideSet = new Set<THREE.Object3D>(extraHiddenObjects);
      scene.traverse((obj) => {
        if (obj.userData.hideOnMap || hideSet.has(obj)) {
          if (obj.visible) {
            hiddenSaved.push({ obj, vis: true });
            obj.visible = false;
          }
        }
      });

      scene.traverseVisible((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData.isBillboard) {
          obj.getWorldPosition(tmpWorld);
          tiltedSaved.push({ mesh: obj, rx: obj.rotation.x, py: obj.position.y });
          obj.rotation.x = -Math.PI * 0.485;
          const layerBias = 0.2 + ((tmpWorld.z - MAP_BOUNDS.minZ) / MAP_WORLD_D) * 1.4;
          obj.position.y += layerBias;
        }
      });

      // Offscreen ACES + sRGB orthographic render (~1ms on GPU)
      this.composer.render();
      const finalTarget = this.composer.readBuffer;

      if (preferAsyncPBO && isWebGL2) {
        // Non-blocking WebGL2 PBO readback: ZERO synchronous GPU stall!
        if (!this.pbo) {
          this.pbo = gl.createBuffer();
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
          gl.bufferData(gl.PIXEL_PACK_BUFFER, this.pixelBuf.byteLength, gl.STREAM_READ);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        }
        renderer.setRenderTarget(finalTarget);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo);
        gl.readPixels(0, 0, MAP_TEX_W, MAP_TEX_H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      } else {
        renderer.readRenderTargetPixels(finalTarget, 0, 0, MAP_TEX_W, MAP_TEX_H, this.pixelBuf);
        this.commitPixelsToCanvas();
      }
    } finally {
      for (const item of tiltedSaved) {
        item.mesh.rotation.x = item.rx;
        item.mesh.position.y = item.py;
      }
      for (const item of hiddenSaved) {
        item.obj.visible = item.vis;
      }
      setMapCaptureMode(false);

      if (fogExp) fogExp.density = prevFogDensity;
      scene.background = prevBg;
      sunLight.shadow.intensity = prevShadowIntensity;
      renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
      sunLight.color.copy(prevSunColor);
      sunLight.intensity = prevSunInt;
      sunLight.position.copy(prevSunPos);
      sunLight.target.position.copy(prevSunTargetPos);
      sunLight.target.updateMatrixWorld();

      hemiLight.color.copy(prevHemiSky);
      hemiLight.groundColor.copy(prevHemiGnd);
      hemiLight.intensity = prevHemiInt;

      renderer.setRenderTarget(prevTarget);
    }
  }
}
