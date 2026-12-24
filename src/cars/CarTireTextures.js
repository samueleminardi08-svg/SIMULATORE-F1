/**
 * Generazione texture PBR battistrada/spalla Pirelli e display OLED volante cockpit.
 */
import * as THREE from 'three';
import { CAR_PHYSICS_CONFIG, TIRE_COMPOUNDS } from '../config/constants.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';
import { clamp } from '../utils/math.js';

const TIRE_TREAD_TEXTURE_SET_CACHE = new Map();
const GLB_TREAD_MATERIAL_CACHE = new Map();
const GLB_SIDEWALL_MATERIAL_CACHE = new Map();
const SIDEWALL_TEXTURE_CACHE = new Map();

function seededRand01(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

/**
 * Genera (e memorizza in cache globale) un set PBR HD per il battistrada:
 * - `map` 1024×1024 (albedo gomma slick / scanalature Wet / graining / blistering)
 * - `bumpMap` 512×512 (micro-grana vulcanizzata, intagli Wet, creste graining e crateri blister)
 * - `roughnessMap` 512×512 (satinatura slick centrale vs spalle opache, gessosità graining e strappi)
 * Aggiornato solo a gradini discreti del 5% (0..20) per zero costo FPS in gara.
 */
export function getTireTreadTextureSet(gBin = 0, bBin = 0, compoundId = 'M') {
  if (typeof document === 'undefined') return null;
  const safeG = clamp(Math.round(gBin), 0, 20);
  const safeB = clamp(Math.round(bBin), 0, 20);
  const comp = TIRE_COMPOUNDS[compoundId] ? compoundId : 'M';
  const key = `${comp}|${safeG}|${safeB}`;
  if (TIRE_TREAD_TEXTURE_SET_CACHE.has(key)) {
    return TIRE_TREAD_TEXTURE_SET_CACHE.get(key);
  }

  const size = 1024;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const ctx = mapCanvas.getContext('2d');
  if (!ctx) return null;

  const auxSize = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = auxSize;
  bumpCanvas.height = auxSize;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = auxSize;
  roughCanvas.height = auxSize;
  const rCtx = roughCanvas.getContext('2d');

  const gRatio = safeG / 20;
  const bRatio = safeB / 20;
  const rand = seededRand01(safeG * 97 + safeB * 521 + comp.charCodeAt(0) * 31);
  const sAux = auxSize / size;

  // 1. Base gomma Pirelli ad alta definizione con sfumatura realistica centro-spalle
  const baseGrad = ctx.createLinearGradient(0, 0, size, 0);
  if (comp === 'W') {
    baseGrad.addColorStop(0.0, '#101318');
    baseGrad.addColorStop(0.16, '#151920');
    baseGrad.addColorStop(0.5, '#191e26');
    baseGrad.addColorStop(0.84, '#151920');
    baseGrad.addColorStop(1.0, '#101318');
  } else {
    baseGrad.addColorStop(0.0, '#12151a');
    baseGrad.addColorStop(0.14, '#191d24');
    baseGrad.addColorStop(0.5, '#21252d');
    baseGrad.addColorStop(0.86, '#191d24');
    baseGrad.addColorStop(1.0, '#12151a');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  if (bCtx) {
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, auxSize, auxSize);
  }
  if (rCtx) {
    // Centro slick caldo leggermente più satinato (~0.62), spalle più opache (~0.82)
    const rGrad = rCtx.createLinearGradient(0, 0, auxSize, 0);
    const centerR = comp === 'W' ? 142 : 162;
    const edgeR = comp === 'W' ? 184 : 212;
    rGrad.addColorStop(0.0, `rgb(${edgeR},${edgeR},${edgeR})`);
    rGrad.addColorStop(0.22, `rgb(${centerR + 14},${centerR + 14},${centerR + 14})`);
    rGrad.addColorStop(0.5, `rgb(${centerR},${centerR},${centerR})`);
    rGrad.addColorStop(0.78, `rgb(${centerR + 14},${centerR + 14},${centerR + 14})`);
    rGrad.addColorStop(1.0, `rgb(${edgeR},${edgeR},${edgeR})`);
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, auxSize, auxSize);
  }

  // Micro-grana vulcanizzata fine (2200 fibre circonferenziali realistiche)
  for (let i = 0; i < 2200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1.0 + rand() * 3.2;
    const h = 6 + rand() * 24;
    const shade = 20 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.55)`;
    ctx.fillRect(x, y, w, h);
    if (bCtx && i < 1200) {
      const bVal = 114 + Math.floor(rand() * 28);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(x * sAux, y * sAux, Math.max(1, w * sAux), Math.max(2, h * sAux));
    }
  }

  // Sottili bande di rotolamento + linea di giunzione stampo Pirelli (scompare con l'usura)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.lineWidth = 1.5;
  for (let x = 22; x < size; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  if (gRatio < 0.25 && bRatio < 0.25 && comp !== 'W') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.fillRect(size * 0.497, 0, 5, size);
    if (bCtx) {
      bCtx.fillStyle = 'rgba(165, 165, 165, 0.5)';
      bCtx.fillRect(auxSize * 0.496, 0, 3, auxSize);
    }
  }

  // 2. Mescola Full Wet ('W'): canali longitudinali profondi + scolpitura drenante a V ad alta definizione
  if (comp === 'W') {
    const drawWetGrooves = (targetCtx, scale, grooveColor, ribHighlight, lw) => {
      targetCtx.fillStyle = grooveColor;
      targetCtx.fillRect(size * 0.31 * scale, 0, 22 * scale, size * scale);
      targetCtx.fillRect(size * 0.67 * scale, 0, 22 * scale, size * scale);
      targetCtx.strokeStyle = grooveColor;
      targetCtx.lineWidth = lw * scale;
      targetCtx.lineCap = 'round';
      for (let y = -size; y < size * 2; y += 76) {
        targetCtx.beginPath();
        targetCtx.moveTo(0, (y + 62) * scale);
        targetCtx.lineTo(size * 0.5 * scale, y * scale);
        targetCtx.lineTo(size * scale, (y + 62) * scale);
        targetCtx.stroke();
      }
      if (ribHighlight) {
        targetCtx.strokeStyle = ribHighlight;
        targetCtx.lineWidth = 2.5 * scale;
        for (let y = -size; y < size * 2; y += 76) {
          targetCtx.beginPath();
          targetCtx.moveTo(0, (y + 52) * scale);
          targetCtx.lineTo(size * 0.5 * scale, (y - 10) * scale);
          targetCtx.lineTo(size * scale, (y + 52) * scale);
          targetCtx.stroke();
        }
      }
    };
    drawWetGrooves(ctx, 1, '#080a0e', 'rgba(255,255,255,0.06)', 20);
    if (bCtx) drawWetGrooves(bCtx, sAux, '#1c1c1c', '#a8a8a8', 22);
    if (rCtx) drawWetGrooves(rCtx, sAux, '#5a5a5a', null, 20);
  }

  // 3. Graining (usura a freddo: fascia grigia gessosa multi-strato, striature e marbles di gomma)
  if (gRatio >= 0.1) {
    const bandAlpha = 0.18 + gRatio * 0.56;
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0.0, 'rgba(138, 144, 154, 0)');
    grad.addColorStop(0.16, `rgba(148, 154, 164, ${(bandAlpha * 0.72).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(182, 188, 198, ${bandAlpha.toFixed(3)})`);
    grad.addColorStop(0.84, `rgba(148, 154, 164, ${(bandAlpha * 0.72).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(138, 144, 154, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    if (rCtx) {
      const rg = rCtx.createLinearGradient(0, 0, auxSize, 0);
      const a = (0.35 + gRatio * 0.6).toFixed(3);
      rg.addColorStop(0.0, 'rgba(242,242,242,0)');
      rg.addColorStop(0.2, `rgba(242,242,242,${a})`);
      rg.addColorStop(0.8, `rgba(242,242,242,${a})`);
      rg.addColorStop(1.0, 'rgba(242,242,242,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(0, 0, auxSize, auxSize);
    }

    const streakCount = Math.round(90 + gRatio * 340);
    for (let i = 0; i < streakCount; i++) {
      const sx = size * (0.11 + rand() * 0.78);
      const sy = rand() * size;
      const sw = 2.0 + rand() * 5.5;
      const sh = 24 + rand() * 96;
      const a = 0.10 + rand() * gRatio * 0.34;
      ctx.fillStyle = `rgba(202, 208, 218, ${a.toFixed(3)})`;
      ctx.fillRect(sx, sy, sw, sh);
      if (bCtx && i % 2 === 0) {
        bCtx.fillStyle = `rgba(195, 195, 195, ${(0.22 + gRatio * 0.4).toFixed(3)})`;
        bCtx.fillRect(sx * sAux, sy * sAux, Math.max(1, sw * sAux), Math.max(4, sh * sAux));
      }
    }
    const pillCount = Math.round(70 + gRatio * 260);
    for (let i = 0; i < pillCount; i++) {
      const px = size * (0.12 + rand() * 0.76);
      const py = rand() * size;
      const pr = 2.0 + rand() * 5.2;
      ctx.fillStyle = `rgba(126, 132, 142, ${(0.28 + gRatio * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      if (bCtx) {
        bCtx.fillStyle = `rgba(225, 225, 225, ${(0.25 + gRatio * 0.45).toFixed(3)})`;
        bCtx.beginPath();
        bCtx.arc(px * sAux, py * sAux, pr * sAux, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // 4. Blistering (surriscaldamento: fascia bruciata + crateri scuri con bordo termico lacerato in bumpMap)
  if (bRatio >= 0.1) {
    const scorchAlpha = 0.24 + bRatio * 0.54;
    const scorchGrad = ctx.createLinearGradient(0, 0, size, 0);
    scorchGrad.addColorStop(0.0, 'rgba(9, 8, 9, 0)');
    scorchGrad.addColorStop(0.22, `rgba(11, 9, 10, ${(scorchAlpha * 0.85).toFixed(3)})`);
    scorchGrad.addColorStop(0.5, `rgba(16, 12, 10, ${scorchAlpha.toFixed(3)})`);
    scorchGrad.addColorStop(0.78, `rgba(11, 9, 10, ${(scorchAlpha * 0.85).toFixed(3)})`);
    scorchGrad.addColorStop(1.0, 'rgba(9, 8, 9, 0)');
    ctx.fillStyle = scorchGrad;
    ctx.fillRect(0, 0, size, size);

    const craterCount = Math.round(28 + bRatio * 180);
    for (let i = 0; i < craterCount; i++) {
      const cx = size * (0.18 + rand() * 0.64);
      const cy = rand() * size;
      const rx = 5.0 + rand() * (7.5 + bRatio * 14.0);
      const ry = 7.0 + rand() * (10.5 + bRatio * 19.0);
      const ang = rand() * Math.PI;

      // Alone termico del cratere (gomma lacerata grigio-bruno)
      ctx.fillStyle = `rgba(120, 96, 80, ${(0.30 + bRatio * 0.44).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx + 3.2, ry + 3.2, ang, 0, Math.PI * 2);
      ctx.fill();

      // Interno profondo del blister
      ctx.fillStyle = `rgba(5, 6, 8, ${(0.66 + bRatio * 0.30).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, ang, 0, Math.PI * 2);
      ctx.fill();

      if (bCtx) {
        bCtx.fillStyle = 'rgba(218, 218, 218, 0.72)';
        bCtx.beginPath();
        bCtx.ellipse(cx * sAux, cy * sAux, (rx + 2.5) * sAux, (ry + 2.5) * sAux, ang, 0, Math.PI * 2);
        bCtx.fill();
        bCtx.fillStyle = 'rgba(18, 18, 18, 0.92)';
        bCtx.beginPath();
        bCtx.ellipse(cx * sAux, cy * sAux, rx * sAux, ry * sAux, ang, 0, Math.PI * 2);
        bCtx.fill();
      }
      if (rCtx) {
        rCtx.fillStyle = 'rgba(248, 248, 248, 0.85)';
        rCtx.beginPath();
        rCtx.ellipse(cx * sAux, cy * sAux, (rx + 2) * sAux, (ry + 2) * sAux, ang, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  map.needsUpdate = true;

  let bumpMap = null;
  if (bCtx) {
    bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.anisotropy = 8;
    bumpMap.needsUpdate = true;
  }

  let roughnessMap = null;
  if (rCtx) {
    roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.anisotropy = 8;
    roughnessMap.needsUpdate = true;
  }

  const texSet = { map, bumpMap, roughnessMap };
  TIRE_TREAD_TEXTURE_SET_CACHE.set(key, texSet);
  return texSet;
}

export function getTireTreadTexture(gBin = 0, bBin = 0, compoundId = 'M') {
  return getTireTreadTextureSet(gBin, bBin, compoundId)?.map || null;
}

function getRecoloredSidewallTexture(baseMap, compoundId = 'M') {
  if (typeof document === 'undefined') return null;
  const spec = TIRE_COMPOUNDS[compoundId] || TIRE_COMPOUNDS.M;
  const key = `${spec.id}|${baseMap?.uuid || 'proc'}`;
  if (SIDEWALL_TEXTURE_CACHE.has(key)) {
    return SIDEWALL_TEXTURE_CACHE.get(key);
  }

  const targetCol = new THREE.Color(spec.colorHex);
  const tr = targetCol.r;
  const tg = targetCol.g;
  const tb = targetCol.b;

  const img = baseMap?.image;
  if (img && img.width > 0 && img.height > 0) {
    try {
      // Mantiene piena risoluzione HD 1024×1024 originale della texture spalla Pirelli SF-26
      const w = Math.min(1024, img.width);
      const h = Math.min(1024, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        let recoloredCount = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // Riconoscimento anti-aliased ad alta precisione della banda rossa Pirelli (zero aloni rossi)
          const maxGB = Math.max(g, b);
          const redExcess = r - maxGB;
          if (r > 78 && redExcess > 24 && r > maxGB * 1.28) {
            const blend = clamp((redExcess - 20) / 55, 0, 1);
            const lum = clamp(r / 215, 0.25, 1.08);
            const nr = Math.min(255, Math.round(tr * 255 * lum));
            const ng = Math.min(255, Math.round(tg * 255 * lum));
            const nb = Math.min(255, Math.round(tb * 255 * lum));
            data[i] = Math.round(r + (nr - r) * blend);
            data[i + 1] = Math.round(g + (ng - g) * blend);
            data[i + 2] = Math.round(b + (nb - b) * blend);
            recoloredCount++;
          }
        }
        if (recoloredCount > 16) {
          ctx.putImageData(imgData, 0, 0);
          const tex = new THREE.CanvasTexture(canvas);
          tex.flipY = baseMap.flipY;
          tex.wrapS = baseMap.wrapS;
          tex.wrapT = baseMap.wrapT;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 16;
          tex.needsUpdate = true;
          SIDEWALL_TEXTURE_CACHE.set(key, tex);
          return tex;
        }
      }
    } catch {
      // Fallback pulito su anello Pirelli procedurale HD
    }
  }

  // Fallback procedurale HD 512×512 con scritte e banda Pirelli del colore mescola
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const swGrad = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.5);
  swGrad.addColorStop(0, '#12151b');
  swGrad.addColorStop(0.65, '#191d25');
  swGrad.addColorStop(1, '#101318');
  ctx.fillStyle = swGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = spec.colorHex;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.39, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  SIDEWALL_TEXTURE_CACHE.set(key, tex);
  return tex;
}

export function getCachedGlbTreadMaterial(baseMat, compoundId, gBin, bBin) {
  if (!baseMat) return null;
  const safeG = clamp(Math.round(gBin), 0, 20);
  const safeB = clamp(Math.round(bBin), 0, 20);
  const comp = TIRE_COMPOUNDS[compoundId] ? compoundId : 'M';
  const key = `${baseMat.uuid}|${comp}|${safeG}|${safeB}`;
  if (GLB_TREAD_MATERIAL_CACHE.has(key)) {
    return GLB_TREAD_MATERIAL_CACHE.get(key);
  }
  const cloned = baseMat.clone();
  cloned.name = baseMat.name || 'tyre_tread';
  const texSet = getTireTreadTextureSet(safeG, safeB, comp);
  if (texSet?.map) {
    cloned.map = texSet.map;
    cloned.color?.setHex?.(0xffffff);
  }
  if (texSet?.bumpMap) {
    cloned.bumpMap = texSet.bumpMap;
    cloned.bumpScale = comp === 'W' ? 0.028 : 0.012 + (safeG / 20) * 0.012 + (safeB / 20) * 0.020;
  }
  if (texSet?.roughnessMap) {
    cloned.roughnessMap = texSet.roughnessMap;
  }
  const gRatio = safeG / 20;
  const bRatio = safeB / 20;
  cloned.roughness = texSet?.roughnessMap
    ? 1.0
    : clamp(0.68 + gRatio * 0.18 + bRatio * 0.16, 0.62, 0.98);
  cloned.metalness = 0.05;
  if ('envMapIntensity' in cloned) {
    cloned.envMapIntensity = comp === 'W' ? 0.95 : 0.72;
  }
  cloned.needsUpdate = true;
  GLB_TREAD_MATERIAL_CACHE.set(key, cloned);
  return cloned;
}

export function getCachedGlbSidewallMaterial(baseMat, compoundId) {
  if (!baseMat) return null;
  const comp = TIRE_COMPOUNDS[compoundId] ? compoundId : 'M';
  const key = `${baseMat.uuid}|${comp}`;
  if (GLB_SIDEWALL_MATERIAL_CACHE.has(key)) {
    return GLB_SIDEWALL_MATERIAL_CACHE.get(key);
  }
  const cloned = baseMat.clone();
  cloned.name = baseMat.name || 'tyre_sides';
  if (comp === 'S' && baseMat.map) {
    baseMat.map.anisotropy = 16;
    cloned.map = baseMat.map;
  } else {
    const recolored = getRecoloredSidewallTexture(baseMat.map, comp);
    if (recolored) {
      cloned.map = recolored;
      cloned.color?.setHex?.(0xffffff);
    }
  }
  cloned.roughness = 0.56;
  cloned.metalness = 0.06;
  if ('envMapIntensity' in cloned) {
    cloned.envMapIntensity = 0.80;
  }
  cloned.needsUpdate = true;
  GLB_SIDEWALL_MATERIAL_CACHE.set(key, cloned);
  return cloned;
}

/**
 * Crea lo schermo LCD OLED dinamico 512×256 del volante F1 (stile EA Sports F1 23/26)
 * + barra superiore a 15 LED di cambiata + estensione piantone sterzo in carbonio,
 * adattato dinamicamente alle metriche geometriche del volante di ciascuna scuderia.
 */
export function createCockpitSteeringOverlay(displayMetrics = null) {
  const group = new THREE.Group();
  group.name = 'F1CockpitWheelOverlay';

  const lcdPos = displayMetrics?.lcdPos || [0, 0.044, -0.0226];
  const lcdSize = displayMetrics?.lcdSize || [0.095, 0.055];
  const lcdPitch = Number.isFinite(displayMetrics?.lcdPitch) ? displayMetrics.lcdPitch : 0;
  const ledPos = displayMetrics?.ledPos || [0, 0.0755, -0.0228];
  const ledSpan = clamp(Number(displayMetrics?.ledSpan) || 0.084, 0.064, 0.145);
  const needsBackplate = Boolean(displayMetrics?.needsBackplate);
  const hideLeds = Boolean(displayMetrics?.hideLeds);
  const isCompactStrip = displayMetrics?.layout === 'compact_strip';
  const isDashMount = displayMetrics?.mount === 'dash';

  // 1. Schermo LCD live allineato esattamente al pannello display del volante o del cruscotto
  const canvasW = 512;
  const canvasH = isCompactStrip ? 128 : 256;
  let lcdCanvas = null;
  let lcdCtx = null;
  let lcdTex = null;
  if (typeof document !== 'undefined') {
    lcdCanvas = document.createElement('canvas');
    lcdCanvas.width = canvasW;
    lcdCanvas.height = canvasH;
    lcdCtx = lcdCanvas.getContext('2d');
    if (lcdCtx) {
      lcdTex = new THREE.CanvasTexture(lcdCanvas);
      lcdTex.colorSpace = THREE.SRGBColorSpace;
      lcdTex.anisotropy = 8;
    }
  }

  // Gruppo locale per schermo + eventuale custodia racing 3D (orientato insieme con lcdPitch)
  const screenPivot = new THREE.Group();
  screenPivot.name = isDashMount ? 'DashDisplayHousingPivot' : 'WheelLcdPivot';
  screenPivot.position.set(lcdPos[0], lcdPos[1], lcdPos[2]);
  screenPivot.rotation.set(lcdPitch, 0, 0);
  group.add(screenPivot);

  if (isDashMount) {
    // Custodia racing motorsport 3D (stile Bosch DDU / Cosworth / MoTeC) in carbonio opaco
    const housingW = lcdSize[0] + 0.014;
    const housingH = lcdSize[1] + (hideLeds ? 0.012 : 0.022);
    const housingD = 0.010;
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      roughness: 0.58,
      metalness: 0.22,
      envMapIntensity: 0.35,
    });
    const housingMesh = new THREE.Mesh(
      new THREE.BoxGeometry(housingW, housingH, housingD),
      housingMat
    );
    housingMesh.name = 'DashDisplayHousing';
    housingMesh.position.set(0, hideLeds ? 0 : 0.004, housingD * 0.5 + 0.0012);
    screenPivot.add(housingMesh);
  } else if (needsBackplate) {
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x090c12,
      roughness: 0.72,
      metalness: 0.12,
      envMapIntensity: 0.30,
    });
    const bezelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(lcdSize[0] + 0.008, lcdSize[1] + 0.008),
      bezelMat
    );
    bezelMesh.name = 'F1CockpitLcdBezel';
    bezelMesh.position.set(0, 0, 0.0008);
    bezelMesh.rotation.set(0, Math.PI, 0);
    screenPivot.add(bezelMesh);
  }

  const lcdMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: lcdTex,
    toneMapped: false,
  });
  const lcdMesh = new THREE.Mesh(new THREE.PlaneGeometry(lcdSize[0], lcdSize[1]), lcdMat);
  lcdMesh.name = 'F1CockpitLcdScreen';
  lcdMesh.position.set(0, 0, 0);
  lcdMesh.rotation.set(0, Math.PI, 0);
  screenPivot.add(lcdMesh);

  // 2. Barra 15 LED shift-light sopra lo schermo LCD (5 verdi, 5 rossi, 5 blu/viola)
  const ledMats = [];
  if (!hideLeds) {
    const ledStep = ledSpan / 14;
    const ledGeo = new THREE.BoxGeometry(Math.min(0.0046, ledStep * 0.76), 0.0040, 0.003);
    if (isDashMount) {
      const ledStartX = -ledSpan * 0.5;
      const localLedY = lcdSize[1] * 0.5 + 0.0062;
      for (let i = 0; i < 15; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0x1e293b, toneMapped: false });
        const led = new THREE.Mesh(ledGeo, mat);
        led.position.set(ledStartX + i * ledStep, localLedY, -0.0004);
        screenPivot.add(led);
        ledMats.push(mat);
      }
    } else {
      const ledStartX = ledPos[0] - ledSpan * 0.5;
      for (let i = 0; i < 15; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0x1e293b, toneMapped: false });
        const led = new THREE.Mesh(ledGeo, mat);
        led.position.set(ledStartX + i * ledStep, ledPos[1], ledPos[2]);
        group.add(led);
        ledMats.push(mat);
      }
    }
  }

  // 3. Estensione piantone sterzo in carbonio nero in Prima persona (solo per montaggio su volante F1)
  const handsGroup = new THREE.Group();
  handsGroup.name = 'F1CockpitSteeringColumnExtension';
  if (!isDashMount) {
    const columnMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d12,
      roughness: 0.90,
      metalness: 0.06,
      envMapIntensity: 0.25,
    });
    const columnMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 0.17, 12),
      columnMat
    );
    columnMesh.rotation.x = Math.PI / 2;
    columnMesh.position.set(0, 0.0, 0.105);
    handsGroup.add(columnMesh);
  }
  handsGroup.visible = false;
  group.add(handsGroup);

  let lastDrawClock = -1;
  let lastDrawnGear = '';

  const formatShortLap = (sec) => {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00.000';
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
  };

  const updateTelemetry = (carState, clockSec = 0) => {
    // 1. LED di cambiata RPM sempre reattivi a 60 FPS (scalati sul profilo fisico reale della vettura)
    const profile = carState ? getVehiclePhysicsProfile(carState) : null;
    const idleRpm = profile?.car?.idleRpm ?? CAR_PHYSICS_CONFIG.idleRpm;
    const maxRpm = profile?.car?.maxRpm ?? CAR_PHYSICS_CONFIG.maxRpm ?? 15000;
    const ledStartRpm = idleRpm + (maxRpm - idleRpm) * 0.38;
    const rpm = carState?.rpm ?? idleRpm;
    const rpmNorm = clamp((rpm - ledStartRpm) / Math.max(1, maxRpm - ledStartRpm), 0, 1);
    const litCount = Math.round(rpmNorm * 15);
    const flashShift = rpmNorm >= 0.94 && Math.floor(clockSec * 18) % 2 === 0;
    for (let i = 0; i < ledMats.length; i++) {
      const mat = ledMats[i];
      if (flashShift) {
        mat.color.setRGB(1.45, 0.45, 1.85);
      } else if (i < litCount) {
        if (i < 5) mat.color.setRGB(0.20, 1.55, 0.42);
        else if (i < 10) mat.color.setRGB(1.75, 0.18, 0.18);
        else mat.color.setRGB(0.28, 1.18, 1.85);
      } else {
        mat.color.setHex(0x141b26);
      }
    }

    if (!lcdCtx || !lcdTex) return;
    const curGearLabel = String(carState?.gearLabel || 'N');
    if (lastDrawClock >= 0 && curGearLabel === lastDrawnGear && clockSec - lastDrawClock < 0.08) return;
    lastDrawClock = clockSec;
    lastDrawnGear = curGearLabel;

    const ctx = lcdCtx;
    const w = canvasW;
    const h = canvasH;

    if (isCompactStrip) {
      // Layout compatto LCD (Renault R25): VELOCITÀ KM/H IN PRIMO PIANO al centro + marcia compatta a sinistra + RPM a destra
      const speedKmh = Math.round(Math.hypot(carState?.vx ?? 0, carState?.vz ?? 0) * 3.6);
      const gear = String(carState?.gearLabel || 'N');
      const rpmVal = Math.max(0, Math.round(rpm));

      ctx.fillStyle = '#07140d';
      ctx.fillRect(0, 0, w, h);

      // Cornice LCD smeraldo scuro
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4;
      ctx.strokeRect(3, 3, w - 6, h - 6);

      // Sinistra: Box Marcia compatto
      ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
      ctx.fillRect(16, 16, 76, 96);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 16, 76, 96);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#86efac';
      ctx.font = '800 15px "Consolas", monospace';
      ctx.fillText('GEAR', 54, 34);
      ctx.fillStyle = gear === 'R' ? '#f87171' : '#ecfdf5';
      ctx.font = '900 60px "Segoe UI", Arial, sans-serif';
      ctx.fillText(gear, 54, 96);

      // Centro (PRIMO PIANO): Velocità KM/H gigante
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4ade80';
      ctx.font = '900 84px "Consolas", monospace';
      ctx.fillText(String(speedKmh), 212, 86);
      ctx.fillStyle = '#86efac';
      ctx.font = '800 20px "Consolas", monospace';
      ctx.fillText('KM/H', 212, 114);

      // Destra: RPM numerico + barra RPM segmentata
      ctx.textAlign = 'right';
      ctx.fillStyle = rpmNorm > 0.90 ? '#f87171' : '#a7f3d0';
      ctx.font = '800 30px "Consolas", monospace';
      ctx.fillText(`${rpmVal} RPM`, w - 18, 50);

      const barX = 326;
      const barY = 68;
      const barW = w - barX - 18;
      const barH = 40;
      const segs = 12;
      const gap = 4;
      const segW = (barW - gap * (segs - 1)) / segs;
      const activeSegs = Math.round(clamp(rpm / Math.max(1, maxRpm), 0.05, 1) * segs);
      for (let i = 0; i < segs; i++) {
        if (i < activeSegs) {
          ctx.fillStyle = i >= 10 ? '#ef4444' : i >= 7 ? '#facc15' : '#22c55e';
        } else {
          ctx.fillStyle = '#0f2619';
        }
        ctx.fillRect(barX + i * (segW + gap), barY, segW, barH);
      }

      lcdTex.needsUpdate = true;
      return;
    }

    // Sfondo OLED nero profondo motorsport
    ctx.fillStyle = '#06090f';
    ctx.fillRect(0, 0, w, h);

    // Cornice sottile e griglia telemetrica
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(4, 62); ctx.lineTo(w - 4, 62);
    ctx.moveTo(140, 4); ctx.lineTo(140, 188);
    ctx.moveTo(372, 4); ctx.lineTo(372, 188);
    ctx.moveTo(4, 188); ctx.lineTo(w - 4, 188);
    ctx.stroke();

    const speedKmh = Math.round(Math.hypot(carState?.vx ?? 0, carState?.vz ?? 0) * 3.6);
    const gear = String(carState?.gearLabel || 'N');
    const aero = carState?.aeroTire || {};
    const comp = aero.compound || 'M';
    const compSpec = TIRE_COMPOUNDS[comp] || TIRE_COMPOUNDS.M;
    const t = carState?.timing || {};
    const wt = aero.wheelTempC || {
      fl: aero.tireTempC ?? 90,
      fr: aero.tireTempC ?? 90,
      rl: aero.tireTempC ?? 90,
      rr: aero.tireTempC ?? 90,
    };

    // TOP LEFT: Marcia compatta (in secondo piano rispetto alla velocità)
    ctx.textAlign = 'center';
    ctx.fillStyle = gear === 'R' ? '#f87171' : '#f8fafc';
    ctx.font = '900 32px "Segoe UI", Arial, sans-serif';
    ctx.fillText(gear, 72, 36);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px sans-serif';
    ctx.fillText('MARCIA', 72, 54);

    // TOP CENTER: Tempo Giro & Delta live
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px "Consolas", monospace';
    ctx.fillText(formatShortLap(t.currentLapTime ?? 0), 256, 30);
    const delta = t.liveDelta;
    const deltaTxt =
      Number.isFinite(delta)
        ? `${delta >= 0 ? '+' : ''}${delta.toFixed(3)}`
        : '±0.000';
    ctx.fillStyle =
      Number.isFinite(delta) && delta < -0.005
        ? '#4ade80'
        : Number.isFinite(delta) && delta > 0.005
          ? '#f87171'
          : '#cbd5e1';
    ctx.font = '800 18px "Consolas", monospace';
    ctx.fillText(deltaTxt, 256, 53);

    // TOP RIGHT: Posizione & Mescola
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 24px "Consolas", monospace';
    ctx.fillText(`P${carState?.racePosition ?? 1}`, 416, 34);
    ctx.fillStyle = compSpec.colorHex;
    ctx.font = '900 22px sans-serif';
    ctx.fillText(comp, 476, 34);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px "Consolas", monospace';
    ctx.fillText(`TYRE ${Math.round((aero.tireHealth ?? 1) * 100)}%`, 442, 54);

    // CENTER (PRIMO PIANO): VELOCITÀ GIGANTE IN KM/H
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 98px "Consolas", monospace';
    ctx.fillText(`${speedKmh}`, 256, 150);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 18px "Consolas", monospace';
    ctx.fillText('KM/H', 256, 178);

    // LEFT & RIGHT: 4 Temperature gomme (FL/RL a sinistra, FR/RR a destra)
    const drawCornerTemp = (label, tempVal, x, y) => {
      const tc = Math.round(tempVal ?? 90);
      ctx.fillStyle = '#64748b';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(label, x, y - 2);
      ctx.fillStyle =
        tc > compSpec.optTempMax + 6
          ? '#f87171'
          : tc < compSpec.optTempMin - 4
            ? '#38bdf8'
            : '#fef08a';
      ctx.font = '800 22px "Consolas", monospace';
      ctx.fillText(`${tc}°C`, x, y + 20);
    };
    drawCornerTemp('FL', wt.fl, 72, 96);
    drawCornerTemp('RL', wt.rl, 72, 154);
    drawCornerTemp('FR', wt.fr, 442, 96);
    drawCornerTemp('RR', wt.rr, 442, 154);

    // BOTTOM STATUS BAR (adattata per classe: F1 / WEC / GT3 / Classic + alert FIA Track Limits)
    const classId = profile?.id || 'f1_modern';
    let barBg = '#16a34a';
    let barTxt =
      classId === 'gt3'
        ? 'GT3 • ABS / TC OK'
        : classId === 'wec_hypercar'
          ? 'WEC • HYPERCAR OK'
          : classId === 'f1_classic' || classId === 'wec_classic'
            ? 'CLASSIC • GRIP OK'
            : 'GRIP OK • ERS ATTIVO';
    if (carState?.pitLimiterActive) {
      barBg = '#2563eb';
      barTxt = `PIT LIMITER ${carState.pitLimitKmh || 80} KM/H`;
    } else if ((t.trackLimitAlertTimer ?? 0) > 0) {
      if (t.trackLimitAlertSeverity === 'bw_flag') {
        barBg = '#e2e8f0';
        barTxt = 'BANDIERA BIANCO-NERA • 3/3 TL';
      } else if (t.trackLimitAlertSeverity === 'penalty') {
        barBg = '#dc2626';
        barTxt =
          t.penaltySeconds > 0
            ? `PENALITÀ +${t.penaltySeconds}s • TRACK LIMITS`
            : 'FIA ART. 33.3 • GIRO ANNULLATO';
      } else {
        barBg = '#d97706';
        barTxt = `TRACK LIMITS ${t.trackLimitsCount}/3 • ATTENZIONE`;
      }
    } else if (aero.wheelLockup) {
      barBg = '#dc2626';
      barTxt = 'BLOCCAGGIO RUOTE!';
    } else if (aero.absActive) {
      barBg = '#0284c7';
      barTxt = 'ABS ATTIVO • FRENATA';
    } else if (carState?.tcActive) {
      barBg = '#ca8a04';
      barTxt = 'TC ATTIVO • TRAZIONE';
    } else if (carState?.pitStopRequested) {
      barBg = '#059669';
      barTxt = `BOX PRENOTATO • NEXT [${carState.nextPitCompound || 'M'}]`;
    } else if (speedKmh >= 265 && (carState?.throttleInput ?? 0) > 0.8) {
      barBg = '#ea580c';
      barTxt = classId === 'f1_modern' ? 'SORPASSO • DEPLOY' : 'FULL THROTTLE';
    } else if (aero.highSpeedBraking) {
      barBg = '#d97706';
      barTxt = 'STACCATA AL LIMITE';
    }

    ctx.fillStyle = barBg;
    ctx.fillRect(14, 198, w - 28, 30);
    ctx.fillStyle = barBg === '#e2e8f0' ? '#090d16' : '#ffffff';
    ctx.font = '900 18px "Segoe UI", Arial, sans-serif';
    ctx.fillText(barTxt, 256, 219);

    // Sottile barra progresso RPM in fondo
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 234, w - 28, 12);
    ctx.fillStyle = rpmNorm > 0.85 ? '#ef4444' : '#22c55e';
    ctx.fillRect(14, 234, (w - 28) * clamp(rpmNorm, 0.08, 1), 12);

    lcdTex.needsUpdate = true;
  };

  // Disegna subito la schermata iniziale così il display non è mai nero al frame 0 o in garage/T-Cam
  updateTelemetry(null, 0);

  return {
    group,
    handsGroup,
    lcdMesh,
    updateTelemetry,
    setVisibleInCockpit(visible) {
      handsGroup.visible = Boolean(visible);
    },
    dispose() {
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
    },
  };
}
