import * as THREE from 'three';
import { ATLAS_MANIFEST, AtlasEntry } from '../data/atlasManifest';

export interface AtlasRect {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

export interface LoadedSpritePair {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  rect?: AtlasRect;
}

class AssetLibrary {
  private loader = new THREE.TextureLoader();
  private atlasCache = new Map<string, LoadedSpritePair>();
  private atlasEmissiveCache = new Map<string, THREE.Texture>();
  private spriteCache = new Map<string, LoadedSpritePair>();
  private emissiveCache = new Map<string, THREE.Texture>();
  private baseTileCache = new Map<
    string,
    { map: THREE.Texture; normalMap: THREE.Texture; mapLoaded: boolean; normLoaded: boolean; mapClones: THREE.Texture[]; normClones: THREE.Texture[] }
  >();
  private tileCache = new Map<string, LoadedSpritePair>();
  private emoteCache = new Map<string, THREE.CanvasTexture>();
  private cosmeticCache = new Map<string, THREE.CanvasTexture>();
  private emissiveWindowTex: THREE.Texture | null = null;
  private contactShadowTex: THREE.Texture | null = null;
  private contactShadowGeom: THREE.PlaneGeometry | null = null;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;

  private configurePixelTex(tex: THREE.Texture, isColor: boolean, repeat = false): THREE.Texture {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    } else {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.needsUpdate = true;
    return tex;
  }

  private getAtlasPair(atlasName: string): LoadedSpritePair {
    const cached = this.atlasCache.get(atlasName);
    if (cached) return cached;

    const map = this.configurePixelTex(
      this.loader.load(`./assets/atlases/${atlasName}.webp`),
      true,
      false
    );
    const normalMap = this.configurePixelTex(
      this.loader.load(`./assets/atlases/${atlasName}_n.webp`),
      false,
      false
    );
    const pair: LoadedSpritePair = { map, normalMap };
    this.atlasCache.set(atlasName, pair);
    return pair;
  }

  public getSprite(id: string): LoadedSpritePair {
    const cached = this.spriteCache.get(id);
    if (cached) return cached;

    const entry: AtlasEntry | undefined = ATLAS_MANIFEST[id];
    if (entry) {
      const atlasPair = this.getAtlasPair(entry.a);
      const pair: LoadedSpritePair = {
        map: atlasPair.map,
        normalMap: atlasPair.normalMap,
        rect: { u0: entry.u0, v0: entry.v0, u1: entry.u1, v1: entry.v1 }
      };
      this.spriteCache.set(id, pair);
      return pair;
    }

    const map = this.configurePixelTex(
      this.loader.load(`./assets/sprites/${id}.png`),
      true,
      false
    );
    const normalMap = this.configurePixelTex(
      this.loader.load(`./assets/sprites/${id}_n.png`),
      false,
      false
    );
    const pair = { map, normalMap };
    this.spriteCache.set(id, pair);
    return pair;
  }

  public applyRectToGeometry(geom: THREE.BufferGeometry, rect?: AtlasRect): void {
    const uv = geom.attributes.uv as THREE.BufferAttribute | undefined;
    if (!uv || uv.count < 4) return;
    if (!rect) {
      uv.setXY(0, 0, 1);
      uv.setXY(1, 1, 1);
      uv.setXY(2, 0, 0);
      uv.setXY(3, 1, 0);
    } else {
      uv.setXY(0, rect.u0, rect.v1);
      uv.setXY(1, rect.u1, rect.v1);
      uv.setXY(2, rect.u0, rect.v0);
      uv.setXY(3, rect.u1, rect.v0);
    }
    uv.needsUpdate = true;
  }

  public applySpriteToMesh(mesh: THREE.Mesh, pair: LoadedSpritePair): void {
    const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    if (mat.map !== pair.map) {
      mat.map = pair.map;
      if ('normalMap' in mat) {
        mat.normalMap = pair.normalMap;
      }
      if (mesh.customDepthMaterial) {
        (mesh.customDepthMaterial as THREE.MeshDepthMaterial).map = pair.map;
      }
    }
    if (mesh.userData.atlasRect !== pair.rect) {
      this.applyRectToGeometry(mesh.geometry, pair.rect);
      mesh.userData.atlasRect = pair.rect;
    }
  }

  public getTile(id: string, repeatX = 1, repeatY = 1): LoadedSpritePair {
    const key = `${id}_${repeatX}_${repeatY}`;
    const cached = this.tileCache.get(key);
    if (cached) return cached;

    let base = this.baseTileCache.get(id);
    if (!base) {
      const rec = {
        map: null as unknown as THREE.Texture,
        normalMap: null as unknown as THREE.Texture,
        mapLoaded: false,
        normLoaded: false,
        mapClones: [] as THREE.Texture[],
        normClones: [] as THREE.Texture[]
      };
      rec.map = this.configurePixelTex(
        this.loader.load(`./assets/tiles/${id}.webp`, () => {
          rec.mapLoaded = true;
          for (const c of rec.mapClones) c.needsUpdate = true;
        }),
        true,
        true
      );
      rec.normalMap = this.configurePixelTex(
        this.loader.load(`./assets/tiles/${id}_n.webp`, () => {
          rec.normLoaded = true;
          for (const c of rec.normClones) c.needsUpdate = true;
        }),
        false,
        true
      );
      this.baseTileCache.set(id, rec);
      base = rec;
    }

    if (repeatX === 1 && repeatY === 1) {
      const pair = { map: base.map, normalMap: base.normalMap };
      this.tileCache.set(key, pair);
      return pair;
    }

    const map = base.map.clone();
    map.repeat.set(repeatX, repeatY);
    map.needsUpdate = base.mapLoaded;
    base.mapClones.push(map);

    const normalMap = base.normalMap.clone();
    normalMap.repeat.set(repeatX, repeatY);
    normalMap.needsUpdate = base.normLoaded;
    base.normClones.push(normalMap);

    const pair = { map, normalMap };
    this.tileCache.set(key, pair);
    return pair;
  }

  public getSpriteEmissive(id: string): THREE.Texture {
    const entry = ATLAS_MANIFEST[id];
    if (entry && entry.a === 'atlas_buildings') {
      const cachedAtlas = this.atlasEmissiveCache.get(entry.a);
      if (cachedAtlas) return cachedAtlas;
      const tex = this.configurePixelTex(this.loader.load(`./assets/atlases/${entry.a}_e.webp`), true, false);
      this.atlasEmissiveCache.set(entry.a, tex);
      return tex;
    }
    const cached = this.emissiveCache.get(id);
    if (cached) return cached;
    const tex = this.configurePixelTex(this.loader.load(`./assets/sprites/${id}_e.png`), true, false);
    this.emissiveCache.set(id, tex);
    return tex;
  }

  public getWindowEmissive(): THREE.Texture {
    if (!this.emissiveWindowTex) {
      this.emissiveWindowTex = this.configurePixelTex(
        this.loader.load('./assets/tiles/cottage_window_emissive.webp'),
        true,
        false
      );
    }
    return this.emissiveWindowTex;
  }

  public getContactShadowTexture(): THREE.Texture {
    if (this.contactShadowTex) return this.contactShadowTex;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(38, 25, 36, 0.44)');
    grad.addColorStop(0.62, 'rgba(38, 25, 36, 0.22)');
    grad.addColorStop(1, 'rgba(38, 25, 36, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.contactShadowTex = tex;
    return tex;
  }

  /**
   * Create a bottom-pivoted HD-2D normal-mapped pixel billboard mesh.
   * Uses alphaTest=0.5 & transparent=false for crisp shadows and depth sorting.
   */
  public createBillboardMesh(
    spriteId: string,
    width: number,
    height: number,
    options?: {
      normalScale?: number;
      roughness?: number;
      castShadow?: boolean;
      receiveShadow?: boolean;
      emissiveSpriteId?: string;
      emissiveColor?: string;
      emissiveIntensity?: number;
    }
  ): THREE.Mesh {
    const pair = this.getSprite(spriteId);
    const geom = new THREE.PlaneGeometry(width, height);
    geom.translate(0, height * 0.5, 0);
    if (pair.rect) {
      this.applyRectToGeometry(geom, pair.rect);
    }

    const ns = options?.normalScale ?? 0.65;
    const mat = new THREE.MeshStandardMaterial({
      map: pair.map,
      normalMap: pair.normalMap,
      normalScale: new THREE.Vector2(ns, ns),
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: options?.roughness ?? 0.9,
      metalness: 0.0,
      ...(options?.emissiveSpriteId
        ? {
            emissiveMap: this.getSpriteEmissive(options.emissiveSpriteId),
            emissive: new THREE.Color(options.emissiveColor ?? '#ffbe59'),
            emissiveIntensity: options.emissiveIntensity ?? 0.35
          }
        : {})
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = options?.castShadow ?? true;
    mesh.receiveShadow = options?.receiveShadow ?? true;
    mesh.userData.isBillboard = true;
    mesh.userData.atlasRect = pair.rect;

    // Crisp silhouette shadow casting matching the 1-bit pixel alpha mask
    if (mesh.castShadow) {
      mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: pair.map,
        alphaTest: 0.5
      });
    }

    return mesh;
  }

  public createContactShadow(radiusX: number, radiusZ = radiusX * 0.72): THREE.Mesh {
    if (!this.contactShadowGeom) {
      this.contactShadowGeom = new THREE.PlaneGeometry(1, 1);
      this.contactShadowGeom.rotateX(-Math.PI / 2);
    }
    if (!this.contactShadowMat) {
      this.contactShadowMat = new THREE.MeshBasicMaterial({
        map: this.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.9
      });
    }
    const mesh = new THREE.Mesh(this.contactShadowGeom, this.contactShadowMat);
    mesh.scale.set(radiusX * 2, 1, radiusZ * 2);
    mesh.position.y = 0.025;
    return mesh;
  }

  public createEmoteCanvasTexture(symbol: string, bgColor = '#fff9eb'): THREE.CanvasTexture {
    const key = `${symbol}|${bgColor}`;
    const cached = this.emoteCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    // Speech bubble pill
    ctx.fillStyle = '#4e3326';
    ctx.beginPath();
    ctx.roundRect(6, 4, 52, 46, 14);
    ctx.fill();
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(10, 8, 44, 38, 11);
    ctx.fill();
    // Little pointer triangle
    ctx.fillStyle = '#4e3326';
    ctx.beginPath();
    ctx.moveTo(26, 49);
    ctx.lineTo(38, 49);
    ctx.lineTo(32, 58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.moveTo(28, 46);
    ctx.lineTo(36, 46);
    ctx.lineTo(32, 53);
    ctx.closePath();
    ctx.fill();

    const isWord = symbol.length > 2 && /^[a-zA-Z!?.\s]+$/.test(symbol);
    ctx.font = isWord ? 'bold 14px monospace' : '26px sans-serif';
    ctx.fillStyle = '#4a2815';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 32, isWord ? 27 : 28);

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.emoteCache.set(key, tex);
    return tex;
  }

  public createStripedAwningTexture(mainColor: string, creamColor = '#fff4df'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    for (let x = 0; x < 64; x += 8) {
      ctx.fillStyle = (x / 8) % 2 === 0 ? mainColor : creamColor;
      ctx.fillRect(x, 0, 8, 28);
      ctx.fillStyle = '#4e3326';
      ctx.fillRect(x, 28, 8, 4);
      ctx.fillStyle = (x / 8) % 2 === 0 ? mainColor : creamColor;
      ctx.fillRect(x + 1, 26, 6, 4);
    }
    ctx.fillStyle = 'rgba(78, 51, 38, 0.14)';
    ctx.fillRect(0, 0, 64, 4);
    ctx.fillRect(0, 22, 64, 3);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createNoticeBoardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 40;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#5e3b28';
    ctx.fillRect(0, 0, 64, 40);
    ctx.fillStyle = '#87573b';
    ctx.fillRect(2, 2, 60, 36);
    ctx.fillStyle = '#cfa370';
    ctx.fillRect(5, 5, 54, 30);
    ctx.fillStyle = '#bc8e5c';
    for (let i = 0; i < 45; i++) {
      ctx.fillRect(6 + ((i * 13) % 51), 6 + ((i * 7) % 27), 2, 1);
    }
    const notes: [number, number, number, number, string][] = [
      [8, 8, 14, 15, '#d95d4c'],
      [25, 7, 15, 13, '#5c9462'],
      [43, 9, 13, 15, '#e8b34d'],
      [19, 22, 18, 10, '#5c8ca6']
    ];
    for (const [nx, ny, nw, nh, pin] of notes) {
      ctx.fillStyle = 'rgba(78,51,38,0.28)';
      ctx.fillRect(nx + 1, ny + 1, nw, nh);
      ctx.fillStyle = '#fff8e6';
      ctx.fillRect(nx, ny, nw, nh);
      ctx.fillStyle = '#b89f82';
      for (let ly = ny + 4; ly < ny + nh - 2; ly += 3) {
        ctx.fillRect(nx + 2, ly, nw - 5, 1);
      }
      ctx.fillStyle = pin;
      ctx.fillRect(nx + Math.floor(nw / 2) - 1, ny + 1, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createBrickOvenTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#8e5744';
    ctx.fillRect(0, 0, 48, 48);
    for (let y = 0; y < 48; y += 6) {
      const off = ((y / 6) % 2) * 6;
      for (let x = -6; x < 48; x += 12) {
        ctx.fillStyle = (x + y) % 18 === 0 ? '#c98664' : '#b56e52';
        ctx.fillRect(x + off + 1, y + 1, 10, 4);
      }
    }
    ctx.fillStyle = '#4e3326';
    ctx.beginPath();
    ctx.arc(24, 24, 12, Math.PI, 0);
    ctx.lineTo(36, 36);
    ctx.lineTo(12, 36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff9838';
    ctx.beginPath();
    ctx.arc(24, 25, 9, Math.PI, 0);
    ctx.lineTo(33, 34);
    ctx.lineTo(15, 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffea8a';
    ctx.fillRect(19, 25, 10, 8);
    ctx.fillStyle = '#d6bfa2';
    ctx.fillRect(0, 36, 48, 4);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public createCosmeticCharmTexture(_icon: string, borderColor: string): THREE.CanvasTexture {
    const cached = this.cosmeticCache.get(borderColor);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4e3326';
    ctx.fillRect(3, 3, 18, 8);
    ctx.fillRect(7, 10, 10, 4);
    ctx.fillStyle = borderColor;
    ctx.fillRect(4, 4, 16, 6);
    ctx.fillRect(8, 10, 8, 3);
    ctx.fillStyle = 'rgba(255,250,235,0.45)';
    ctx.fillRect(5, 4, 14, 2);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cosmeticCache.set(borderColor, tex);
    return tex;
  }

  public createDoormatTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 20;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#5e3c26';
    ctx.fillRect(0, 0, 32, 20);
    ctx.fillStyle = '#c88f54';
    ctx.fillRect(2, 2, 28, 16);
    for (let y = 3; y < 17; y += 2) {
      for (let x = 3; x < 29; x += 2) {
        ctx.fillStyle = (x + y) % 4 === 0 ? '#b67d44' : '#d6a063';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#875434';
    ctx.fillRect(4, 4, 24, 1);
    ctx.fillRect(4, 15, 24, 1);
    ctx.fillRect(4, 4, 1, 12);
    ctx.fillRect(27, 4, 1, 12);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}

export const assets = new AssetLibrary();
