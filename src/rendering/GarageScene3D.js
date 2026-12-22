/**
 * Showroom 3D Dark-Luxury F1 in Three.js:
 * - Studio Dark-Luxury ('home' / 'vehicle') con pavimento scuro lucido + Reflector + anello LED scuderia
 * - Stanza Poligonale 3D ('team'): stessa identità scura dark-luxury ma racchiusa in una stanza 3D
 *   chiusa a 360° con pareti poligonali sfaccettate 3D tinte sul colore scuderia, pilastri carbon,
 *   zoccolini LED perimetrali e travi/luci studio a soffitto.
 * - Sicuro per esecuzione headless in Node.js (guard `typeof document/window !== 'undefined'`).
 */

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createF1CarMesh } from '../cars/CarModel3D.js';

const _GS_UP = new THREE.Vector3(0, 1, 0);
const _GS_BASE_POS = new THREE.Vector3();
const _GS_BASE_LOOK = new THREE.Vector3();
const _GS_FWD = new THREE.Vector3();
const _GS_RIGHT = new THREE.Vector3();
const _GS_TARGET_POS = new THREE.Vector3();
const _GS_TARGET_LOOK = new THREE.Vector3();

function hash2D(ix, iy) {
  let h = ix * 374761393 + iy * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function parseHexColor(hex) {
  const clean = String(hex || '#dc0000').replace('#', '').trim();
  const norm =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const val = parseInt(norm, 16);
  if (!Number.isFinite(val)) return { r: 220, g: 0, b: 0 };
  return {
    r: (val >> 16) & 255,
    g: (val >> 8) & 255,
    b: val & 255,
  };
}

function createDarkStudioFloorTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, 512, 512);

  // Griglia tecnica sottilissima stile galleria del vento / paddock F1
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(225, 6, 0, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 510, 510);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Crea una parete poligonale low-poly 3D con triangoli sfaccettati e rilievo Z,
 * con metadati per ricolorazione dinamica sul colore della scuderia.
 */
function createLowPolyWallMesh(
  width,
  height,
  cols,
  rows,
  depthAmp,
  seedOffset,
  wallMat,
  edgeMat
) {
  const cellW = width / cols;
  const cellH = height / rows;

  const grid = [];
  for (let r = 0; r <= rows; r++) {
    const rowPts = [];
    for (let c = 0; c <= cols; c++) {
      const isEdgeX = c === 0 || c === cols;
      const isEdgeY = r === 0 || r === rows;
      const jx = isEdgeX ? 0 : (hash2D(c * 3 + 11 + seedOffset, r * 5 + 7) - 0.5) * cellW * 0.72;
      const jy = isEdgeY ? 0 : (hash2D(c * 7 + 97, r * 3 + 53 + seedOffset) - 0.5) * cellH * 0.72;
      const jz =
        isEdgeX || isEdgeY
          ? 0
          : (hash2D(c * 13 + seedOffset, r * 17 + 23) - 0.5) * 2.0 * depthAmp;
      rowPts.push([
        -width * 0.5 + c * cellW + jx,
        r * cellH + jy,
        jz,
      ]);
    }
    grid.push(rowPts);
  }

  const positions = [];
  const colors = [];
  const facetMeta = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p00 = grid[r][c];
      const p10 = grid[r][c + 1];
      const p01 = grid[r + 1][c];
      const p11 = grid[r + 1][c + 1];
      const flipDiag = hash2D(c + 19 + seedOffset, r + 31) > 0.48;

      const tris = flipDiag
        ? [
            [p00, p10, p11],
            [p00, p11, p01],
          ]
        : [
            [p00, p10, p01],
            [p10, p11, p01],
          ];

      for (let t = 0; t < tris.length; t++) {
        const tri = tris[t];
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
        const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        const nx = cx / width + 0.5;
        const ny = cy / height;
        const noise = hash2D(c * 5 + t * 13 + seedOffset, r * 7 + 17);
        const facetTilt = hash2D(c * 11 + r * 3, t * 29 + 5 + seedOffset);
        const radial = Math.max(0.22, 1.0 - Math.abs(nx - 0.5) * 0.65 - Math.abs(ny - 0.48) * 0.35);

        facetMeta.push({ facetTilt, lightMask: radial, noise });

        for (const v of tri) {
          positions.push(v[0], v[1], v[2]);
          colors.push(0.08, 0.1, 0.14);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const wallMesh = new THREE.Mesh(geo, wallMat);
  wallMesh.receiveShadow = true;
  wallMesh.userData.facetMeta = facetMeta;

  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 4), edgeMat);
  edges.position.z = 0.002;
  wallMesh.add(edges);

  return wallMesh;
}

export class GarageScene3D {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'GarageShowroom3D';
    this.group.visible = false;

    this.viewMode = 'home'; // 'home' | 'team' | 'track' | 'vehicle' | 'main'
    this.autoRotate = false;
    this._orbitAngle = 0.68;
    this._orbitPitch = 0.26;
    this._orbitRadius = 5.85;
    this._userOrbitActive = false;
    this._camPos = new THREE.Vector3(5.0, 1.95, 5.15);
    this._camLook = new THREE.Vector3(-0.15, 0.52, 0.05);

    this._studioBaseGroup = new THREE.Group();
    this._studioBaseGroup.name = 'DarkStudioEnvironment';
    this._polygonalRoomGroup = new THREE.Group();
    this._polygonalRoomGroup.name = 'PolygonalShowroomRoom';
    this._polygonalRoomGroup.visible = false;
    this.group.add(this._studioBaseGroup, this._polygonalRoomGroup);

    this._polyWalls = [];
    this._roomLights = [];
    this._lastPolyColorHex = '';
    this.shadowRefreshFrames = 4;

    this._buildEnvironment();
    this._buildShowcaseCar();
  }

  requestShadowRefresh(frames = 4) {
    this.shadowRefreshFrames = Math.max(this.shadowRefreshFrames, frames);
  }

  _buildEnvironment() {
    this._buildDarkStudioBase();
    this._buildPolygonalRoom();
  }

  _buildDarkStudioBase() {
    const floorTex = createDarkStudioFloorTexture();

    // 1. Riflesso speculare reale sul pavimento scuro sotto la vettura
    this._mirror = null;
    if (typeof window !== 'undefined') {
      const mirrorGeo = new THREE.PlaneGeometry(36, 32);
      const mirror = new Reflector(mirrorGeo, {
        clipBias: 0.003,
        textureWidth: 384,
        textureHeight: 384,
        color: 0x3b4254,
      });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.y = 0.001;
      this._mirror = mirror;
      this._studioBaseGroup.add(mirror);
    }

    // Pavimento scuro lucido semitrasparente sopra il reflector per riflesso morbido e profondo
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x090c12,
      map: floorTex,
      roughness: 0.14,
      metalness: 0.68,
      transparent: true,
      opacity: 0.82,
    });
    this._floorMat = floorMat;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 36), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.004;
    floor.receiveShadow = true;
    this._studioBaseGroup.add(floor);

    // 2. Pedana circolare scura satinata sotto la monoposto con solo anello esterno luminoso
    const padGroup = new THREE.Group();
    padGroup.rotation.y = -0.58;
    padGroup.position.y = 0.008;

    this.padBorderMat = new THREE.MeshStandardMaterial({
      color: 0xdc0000,
      emissive: 0xdc0000,
      emissiveIntensity: 0.58,
      roughness: 0.3,
      metalness: 0.5,
    });

    const borderFrameGeo = new THREE.RingGeometry(3.32, 3.39, 96);
    borderFrameGeo.rotateX(-Math.PI / 2);
    const borderRing = new THREE.Mesh(borderFrameGeo, this.padBorderMat);
    padGroup.add(borderRing);

    this.padGroup = padGroup;
    this._studioBaseGroup.add(padGroup);

    // 3. Barre luminose studio
    const stripGeo = new THREE.BoxGeometry(4.2, 0.06, 0.24);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (const [lx, lz] of [
      [-3.2, -1.8],
      [3.2, -1.8],
      [0, 1.4],
    ]) {
      const tube = new THREE.Mesh(stripGeo, stripMat);
      tube.position.set(lx, 7.2, lz);
      this._studioBaseGroup.add(tube);
    }

    const keySpot = new THREE.SpotLight(0xfffbeb, 42, 32, Math.PI / 4, 0.65, 1.15);
    keySpot.position.set(4.5, 7.8, 5.2);
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.set(1024, 1024);
    this._keySpot = keySpot;
    this._studioBaseGroup.add(keySpot, keySpot.target);

    this.teamAccentSpot = new THREE.SpotLight(0xdc0000, 12, 26, Math.PI / 3.0, 0.95, 1.2);
    this.teamAccentSpot.position.set(-6.0, 6.4, -4.6);
    this._studioBaseGroup.add(this.teamAccentSpot, this.teamAccentSpot.target);

    this.teamFillLight = new THREE.DirectionalLight(0xdc0000, 0.36);
    this.teamFillLight.position.set(0, 4.5, -6.0);
    this._studioBaseGroup.add(this.teamFillLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.65);
    rimLight.position.set(-4.8, 4.8, 4.6);
    this._rimLight = rimLight;
    this._studioBaseGroup.add(rimLight);
  }

  _buildPolygonalRoom() {
    const roomW = 23.6;
    const roomH = 6.55;
    const frontZ = -7.8;
    const backZ = 9.8;
    const roomD = backZ - frontZ; // 17.6m
    const centerZ = (frontZ + backZ) * 0.5; // +1.0m
    const halfX = roomW * 0.5; // 11.8m

    this.polyWallMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.44,
      flatShading: true,
    });
    this.polyEdgeMat = new THREE.LineBasicMaterial({
      color: 0xdc0000,
      transparent: true,
      opacity: 0.16,
    });

    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x0a0d14,
      roughness: 0.55,
      metalness: 0.32,
    });
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0x090c12,
      roughness: 0.65,
      metalness: 0.25,
    });
    this.roomLedTrimMat = new THREE.MeshStandardMaterial({
      color: 0xdc0000,
      emissive: 0xdc0000,
      emissiveIntensity: 0.62,
      roughness: 0.25,
      metalness: 0.4,
    });
    const lightBarMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    // 1. 4 Pareti poligonali 3D sfaccettate chiuse a 360°
    const frontWall = createLowPolyWallMesh(
      roomW,
      roomH,
      14,
      5,
      0.17,
      11,
      this.polyWallMat,
      this.polyEdgeMat
    );
    frontWall.position.set(0, 0, frontZ);

    const backWall = createLowPolyWallMesh(
      roomW,
      roomH,
      14,
      5,
      0.17,
      53,
      this.polyWallMat,
      this.polyEdgeMat
    );
    backWall.position.set(0, 0, backZ);
    backWall.rotation.y = Math.PI;

    const leftWall = createLowPolyWallMesh(
      roomD,
      roomH,
      10,
      5,
      0.17,
      97,
      this.polyWallMat,
      this.polyEdgeMat
    );
    leftWall.position.set(-halfX, 0, centerZ);
    leftWall.rotation.y = Math.PI / 2;

    const rightWall = createLowPolyWallMesh(
      roomD,
      roomH,
      10,
      5,
      0.17,
      149,
      this.polyWallMat,
      this.polyEdgeMat
    );
    rightWall.position.set(halfX, 0, centerZ);
    rightWall.rotation.y = -Math.PI / 2;

    this._polyWalls = [frontWall, backWall, leftWall, rightWall];
    this._polygonalRoomGroup.add(...this._polyWalls);

    // 2. Pilastri angolari, costoloni, zoccolino e linea LED perimetrale scuderia
    for (const [px, pz] of [
      [-halfX + 0.05, frontZ + 0.05],
      [halfX - 0.05, frontZ + 0.05],
      [-halfX + 0.05, backZ - 0.05],
      [halfX - 0.05, backZ - 0.05],
    ]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, roomH, 0.42),
        pillarMat
      );
      pillar.position.set(px, roomH * 0.5, pz);
      this._polygonalRoomGroup.add(pillar);
    }

    for (const mx of [-5.8, 5.8]) {
      for (const [wz, dir] of [
        [frontZ, 1],
        [backZ, -1],
      ]) {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, roomH, 0.24),
          pillarMat
        );
        rib.position.set(mx, roomH * 0.5, wz + dir * 0.08);
        this._polygonalRoomGroup.add(rib);
      }
    }

    // Zoccolini + cornici soffitto + linea LED su pareti front/back
    for (const [wz, dir] of [
      [frontZ, 1],
      [backZ, -1],
    ]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.16, 0.22), pillarMat);
      skirt.position.set(0, 0.08, wz + dir * 0.08);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.18, 0.24), pillarMat);
      crown.position.set(0, roomH - 0.09, wz + dir * 0.08);
      const led = new THREE.Mesh(new THREE.BoxGeometry(roomW - 0.3, 0.05, 0.08), this.roomLedTrimMat);
      led.position.set(0, 0.19, wz + dir * 0.15);
      this._polygonalRoomGroup.add(skirt, crown, led);
    }

    // Zoccolini + cornici soffitto + linea LED su pareti laterali
    for (const [wx, dir] of [
      [-halfX, 1],
      [halfX, -1],
    ]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, roomD), pillarMat);
      skirt.position.set(wx + dir * 0.08, 0.08, centerZ);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, roomD), pillarMat);
      crown.position.set(wx + dir * 0.08, roomH - 0.09, centerZ);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, roomD - 0.3), this.roomLedTrimMat);
      led.position.set(wx + dir * 0.15, 0.19, centerZ);
      this._polygonalRoomGroup.add(skirt, crown, led);
    }

    // 3. Soffitto dark-luxury con travi e griglia 3x2 barre LED studio
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, roomH, centerZ);
    this._polygonalRoomGroup.add(ceiling);

    for (const bz of [-4.2, 0.8, 5.8]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.16, 0.22), pillarMat);
      beam.position.set(0, roomH - 0.08, bz);
      this._polygonalRoomGroup.add(beam);
    }

    const barGeo = new THREE.BoxGeometry(4.2, 0.06, 0.26);
    for (const lx of [-5.2, 0, 5.2]) {
      for (const lz of [-2.4, 3.2]) {
        const bar = new THREE.Mesh(barGeo, lightBarMat);
        bar.position.set(lx, roomH - 0.05, lz);
        this._polygonalRoomGroup.add(bar);
      }
    }

    // 4. Luci radenti sulle pareti poligonali per esaltare le sfaccettature 3D
    const wallLightA = new THREE.PointLight(0xdc0000, 7.5, 22, 1.35);
    wallLightA.position.set(-4.8, 4.9, frontZ + 2.6);
    const wallLightB = new THREE.PointLight(0xdc0000, 7.5, 22, 1.35);
    wallLightB.position.set(4.8, 4.9, backZ - 2.6);
    this._roomLights = [wallLightA, wallLightB];
    this._polygonalRoomGroup.add(wallLightA, wallLightB);

    this._updateLowPolyWallColors('#dc0000');
  }

  _updateLowPolyWallColors(accentHex = '#dc0000') {
    const safeHex = String(accentHex || '#dc0000').trim();
    if (safeHex !== this._lastPolyColorHex) {
      this._lastPolyColorHex = safeHex;
      const tint = parseHexColor(safeHex);
      const baseShadow = { r: 6, g: 8, b: 12 };
      const baseDark = { r: 12, g: 15, b: 22 };
      const baseMid = { r: 22, g: 27, b: 36 };
      const baseHigh = { r: 34, g: 41, b: 54 };
      const tmpColor = new THREE.Color();

      for (const wall of this._polyWalls) {
        const meta = wall.userData?.facetMeta;
        const colorAttr = wall.geometry?.getAttribute?.('color');
        if (!meta || !colorAttr) continue;

        for (let i = 0; i < meta.length; i++) {
          const { facetTilt, lightMask, noise } = meta[i];
          let base = baseMid;
          if (facetTilt < 0.24) base = baseShadow;
          else if (facetTilt < 0.56) base = baseDark;
          else if (facetTilt > 0.84) base = baseHigh;

          const tintBlend = Math.min(
            0.78,
            0.55 * (0.3 + noise * 0.9) * lightMask
          );
          const r = (base.r * (1 - tintBlend) + tint.r * tintBlend) / 255;
          const g = (base.g * (1 - tintBlend) + tint.g * tintBlend) / 255;
          const b = (base.b * (1 - tintBlend) + tint.b * tintBlend) / 255;
          tmpColor.setRGB(r, g, b, THREE.SRGBColorSpace);

          const vStart = i * 3;
          for (let k = 0; k < 3; k++) {
            colorAttr.setXYZ(vStart + k, tmpColor.r, tmpColor.g, tmpColor.b);
          }
        }
        colorAttr.needsUpdate = true;
      }
    }

    if (this.polyEdgeMat) {
      this.polyEdgeMat.color.set(safeHex);
    }
    if (this.roomLedTrimMat) {
      this.roomLedTrimMat.color.set(safeHex);
      this.roomLedTrimMat.emissive.set(safeHex);
    }
    for (const l of this._roomLights) {
      l.color.set(safeHex);
    }
  }

  _buildShowcaseCar() {
    this.mainCar = createF1CarMesh({
      teamId: 'ferrari',
      primaryColor: '#dc0000',
      accentColor: '#111318',
      wingColor: '#f8fafc',
      driverNumber: 16,
      driverName: 'Charles Leclerc',
      driverCode: 'LEC',
      useFastShadowProxy: false,
    });
    this.mainCar.root.position.set(0, 0.012, 0);
    this.mainCar.root.rotation.y = -0.58;
    this.mainCar.setCockpitView(false);
    this.mainCar.setDriverVisible(false);
    this.group.add(this.mainCar.root);
  }

  updateAppearance(appearance = {}) {
    if (this.mainCar) {
      this.mainCar.setAppearance({
        teamId: appearance.teamId,
        modelVariant: appearance.modelVariant,
        primaryColor: appearance.primaryColor,
        secondaryColor: appearance.secondaryColor,
        wingColor: appearance.wingColor,
        driverNumber: appearance.driverNumber,
        driverName: appearance.driverName,
        driverCode: appearance.driverCode,
        roughness: appearance.roughness,
        metalness: appearance.metalness,
      });
      this.requestShadowRefresh(4);
    }
    const accentHex = appearance?.primaryColor || '#dc0000';
    if (this.teamAccentSpot) {
      this.teamAccentSpot.color.set(accentHex);
    }
    if (this.teamFillLight) {
      this.teamFillLight.color.set(accentHex);
    }
    if (this.padBorderMat) {
      this.padBorderMat.color.set(accentHex);
      this.padBorderMat.emissive.set(accentHex);
    }
    this._updateLowPolyWallColors(accentHex);
  }

  setViewMode(viewMode = 'home') {
    const allowed = new Set(['home', 'main', 'team', 'track', 'vehicle']);
    const nextMode = allowed.has(viewMode) ? viewMode : 'home';
    const isTeamMode = nextMode === 'team';

    if (this._polygonalRoomGroup) {
      this._polygonalRoomGroup.visible = isTeamMode;
    }
    if (this.mainCar) {
      this.mainCar.root.position.y = 0.012;
    }

    if (this.viewMode !== nextMode) {
      this._userOrbitActive = false;
      this.autoRotate = false;
      if (isTeamMode) {
        this._orbitAngle = 0.56;
        this._orbitPitch = 0.23;
        this._orbitRadius = 6.25;
      } else if (nextMode === 'vehicle') {
        this._orbitAngle = 0.54;
        this._orbitPitch = 0.21;
        this._orbitRadius = 6.35;
      }
    }
    this.viewMode = nextMode;
  }

  rotateOrbit(deltaYaw = 0, deltaPitch = 0) {
    this._userOrbitActive = true;
    this._orbitAngle -= deltaYaw;
    this._orbitPitch = Math.max(0.10, Math.min(1.02, this._orbitPitch + deltaPitch));
  }

  zoomOrbit(deltaZoom = 0) {
    this._userOrbitActive = true;
    const minR = 3.6;
    const maxR = this.viewMode === 'team' ? 7.4 : this.viewMode === 'vehicle' ? 8.5 : 9.5;
    this._orbitRadius = Math.max(minR, Math.min(maxR, this._orbitRadius + deltaZoom));
  }

  resetOrbit() {
    this._userOrbitActive = false;
    this.autoRotate = false;
    if (this.viewMode === 'vehicle') {
      this._orbitAngle = 0.54;
      this._orbitPitch = 0.21;
      this._orbitRadius = 6.35;
    } else if (this.viewMode === 'team') {
      this._orbitAngle = 0.56;
      this._orbitPitch = 0.23;
      this._orbitRadius = 6.25;
    } else {
      this._orbitAngle = 0.64;
      this._orbitPitch = 0.24;
      this._orbitRadius = 5.75;
    }
  }

  setAutoRotate(enabled) {
    this.autoRotate = Boolean(enabled);
  }

  toggleAutoRotate() {
    this.autoRotate = !this.autoRotate;
    return this.autoRotate;
  }

  updateCamera(camera, dt = 1 / 60) {
    if (!camera) return;

    camera.up.set(0, 1, 0);
    const desiredFov = this.viewMode === 'vehicle' ? 48 : this.viewMode === 'team' ? 55 : 58;
    if (camera.fov !== desiredFov) {
      camera.fov = desiredFov;
      camera.updateProjectionMatrix();
    }

    const targetPos = _GS_TARGET_POS;
    const targetLook = _GS_TARGET_LOOK;

    if (this.viewMode === 'vehicle') {
      if (this.autoRotate) {
        this._orbitAngle += dt * 0.42;
      }
      const cosPitch = Math.cos(this._orbitPitch);
      _GS_BASE_POS.set(
        Math.sin(this._orbitAngle) * cosPitch * this._orbitRadius,
        Math.sin(this._orbitPitch) * this._orbitRadius + 0.28,
        Math.cos(this._orbitAngle) * cosPitch * this._orbitRadius
      );
      _GS_BASE_LOOK.set(0, 0.30, 0.04);
      _GS_FWD.subVectors(_GS_BASE_LOOK, _GS_BASE_POS).normalize();
      _GS_RIGHT.crossVectors(_GS_FWD, _GS_UP).normalize();
      const heroShift = -Math.min(1.05, this._orbitRadius * 0.165);
      targetPos.copy(_GS_BASE_POS).addScaledVector(_GS_RIGHT, heroShift);
      targetLook.copy(_GS_BASE_LOOK).addScaledVector(_GS_RIGHT, heroShift);
    } else if (this.viewMode === 'team') {
      if (this.autoRotate) {
        this._orbitAngle += dt * 0.42;
      }
      const cosPitch = Math.cos(this._orbitPitch);
      _GS_BASE_POS.set(
        Math.sin(this._orbitAngle) * cosPitch * this._orbitRadius,
        Math.sin(this._orbitPitch) * this._orbitRadius + 0.34,
        Math.cos(this._orbitAngle) * cosPitch * this._orbitRadius
      );
      _GS_BASE_LOOK.set(0, 0.30, 0.04);
      _GS_FWD.subVectors(_GS_BASE_LOOK, _GS_BASE_POS).normalize();
      _GS_RIGHT.crossVectors(_GS_FWD, _GS_UP).normalize();
      // Sposta la camera a sinistra (-_GS_RIGHT) così la monoposto è centrata nello spazio aperto a destra accanto alle foto piloti
      const teamRightShift = -Math.min(1.62, this._orbitRadius * 0.235);
      targetPos.copy(_GS_BASE_POS).addScaledVector(_GS_RIGHT, teamRightShift);
      targetLook.copy(_GS_BASE_LOOK).addScaledVector(_GS_RIGHT, teamRightShift);
    } else if (this.autoRotate) {
      this._orbitAngle += dt * 0.45;
      const cosPitch = Math.cos(this._orbitPitch);
      targetPos.set(
        Math.sin(this._orbitAngle) * cosPitch * this._orbitRadius,
        Math.sin(this._orbitPitch) * this._orbitRadius + 0.35,
        Math.cos(this._orbitAngle) * cosPitch * this._orbitRadius
      );
      targetLook.set(0, 0.42, 0);
    } else if (this._userOrbitActive) {
      const cosPitch = Math.cos(this._orbitPitch);
      targetPos.set(
        Math.sin(this._orbitAngle) * cosPitch * this._orbitRadius,
        Math.sin(this._orbitPitch) * this._orbitRadius + 0.32,
        Math.cos(this._orbitAngle) * cosPitch * this._orbitRadius
      );
      targetLook.set(0, 0.25, 0);
    } else {
      targetPos.set(4.95, 1.98, 5.1);
      targetLook.set(-0.18, 0.5, 0.02);
    }

    const alpha = Math.min(1, dt * 6.5);
    this._camPos.lerp(targetPos, alpha);
    this._camLook.lerp(targetLook, alpha);

    camera.position.copy(this._camPos);
    camera.lookAt(this._camLook);
  }

  setQuality(qualityCfg) {
    const wantReflector = Boolean(qualityCfg?.garageReflector ?? true);
    const vis = qualityCfg?.visual || {};
    if (this._mirror) {
      this._mirror.visible = wantReflector;
      const mirrorSize = Math.max(256, Math.min(1024, Math.round(qualityCfg?.garageReflectorSize || 384)));
      const rt = this._mirror.getRenderTarget?.();
      if (rt && (rt.width !== mirrorSize || rt.height !== mirrorSize)) {
        rt.setSize(mirrorSize, mirrorSize);
      }
    }
    if (this._floorMat) {
      const qid = qualityCfg?.id || 'high';
      this._floorMat.opacity = wantReflector ? (qid === 'ultra' ? 0.74 : 0.84) : 0.97;
      this._floorMat.roughness = qid === 'ultra' ? 0.09 : qid === 'high' ? 0.14 : 0.42;
      this._floorMat.needsUpdate = true;
    }
    if (this._keySpot) {
      const sunScale = vis.sunScale ?? 1.0;
      this._keySpot.intensity = 42 * sunScale;
      if (this._keySpot.shadow) {
        const shadowSize = Math.max(512, Math.min(2048, qualityCfg?.garageShadowMapSize || 1024));
        if (this._keySpot.shadow.mapSize.x !== shadowSize || this._keySpot.shadow.mapSize.y !== shadowSize) {
          this._keySpot.shadow.mapSize.set(shadowSize, shadowSize);
          if (this._keySpot.shadow.map) {
            this._keySpot.shadow.map.dispose();
            this._keySpot.shadow.map = null;
          }
        }
      }
    }
    if (this._rimLight) {
      this._rimLight.intensity = 0.65 * (vis.envScale ?? 1.0);
    }
    if (this.padBorderMat) {
      const glowMul = (vis.bloomScale ?? 1.0) > 1.3 ? 1.55 : (vis.bloomScale ?? 1.0) > 0.5 ? 1.0 : 0.65;
      this.padBorderMat.emissiveIntensity = 0.58 * glowMul;
    }
    this.requestShadowRefresh(4);
  }

  dispose() {
    this.mainCar?.dispose?.();
    this.group.traverse((obj) => {
      if (obj.getRenderTarget) {
        obj.getRenderTarget()?.dispose?.();
      }
      if (obj.dispose && obj !== this) {
        obj.dispose();
      }
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material)
        ? obj.material
        : obj.material
          ? [obj.material]
          : [];
      for (const m of mats) {
        if (!m) continue;
        m.map?.dispose?.();
        m.normalMap?.dispose?.();
        m.roughnessMap?.dispose?.();
        m.dispose?.();
      }
    });
  }
}
