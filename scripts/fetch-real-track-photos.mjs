/**
 * Scarica e ottimizza foto REALI ad alta risoluzione (1600x900 WebP) da Wikipedia / Wikimedia Commons
 * per tutti i 24 circuiti del calendario F1 2026.
 * Strategia gentile anti-429:
 *   - 1 sola chiamata Wikipedia (immagini curate della pagina del circuito)
 *   - 1 sola chiamata Commons Category se mancano scatti
 *   - download via thumburl 1920px (veloce e nitido)
 *   - stato persistente in scripts/.cache/real-track-photos-manifest.json
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT_ROOT = path.resolve('public', 'assets', 'tracks');
const MANIFEST_PATH = path.resolve('scripts', '.cache', 'real-track-photos-manifest.json');
const TARGET_W = 1600;
const TARGET_H = 900;
const UA = 'GiocoF1-2026-RealTrackPhotos/1.0 (local-dev)';
const SHOTS = ['overview', 'pit_straight', 'sector_mid', 'sector_final'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TRACKS = {
  albert_park_2026: { wiki: 'Albert_Park_Circuit', cat: 'Albert Park Circuit' },
  shanghai_2026: { wiki: 'Shanghai_International_Circuit', cat: 'Shanghai International Circuit' },
  suzuka_2026: { wiki: 'Suzuka_Circuit', cat: 'Suzuka Circuit' },
  bahrain_2026: { wiki: 'Bahrain_International_Circuit', cat: 'Bahrain International Circuit' },
  jeddah_2026: { wiki: 'Jeddah_Corniche_Circuit', cat: 'Jeddah Corniche Circuit' },
  miami_2026: { wiki: 'Miami_International_Autodrome', cat: 'Miami International Autodrome' },
  montreal_2026: { wiki: 'Circuit_Gilles_Villeneuve', cat: 'Circuit Gilles-Villeneuve' },
  monaco_2026: { wiki: 'Circuit_de_Monaco', cat: 'Circuit de Monaco' },
  barcelona_2026: { wiki: 'Circuit_de_Barcelona-Catalunya', cat: 'Circuit de Barcelona-Catalunya' },
  red_bull_ring_2026: { wiki: 'Red_Bull_Ring', cat: 'Red Bull Ring' },
  silverstone_2026: { wiki: 'Silverstone_Circuit', cat: 'Silverstone Circuit' },
  spa_2026: { wiki: 'Circuit_de_Spa-Francorchamps', cat: 'Circuit de Spa-Francorchamps' },
  hungaroring_2026: { wiki: 'Hungaroring', cat: 'Hungaroring' },
  zandvoort_2026: { wiki: 'Circuit_Zandvoort', cat: 'Circuit Zandvoort' },
  monza_2026: { wiki: 'Autodromo_Nazionale_Monza', cat: 'Autodromo Nazionale Monza' },
  madrid_2026: { wiki: 'Madring', cat: 'IFEMA Madrid' },
  baku_2026: { wiki: 'Baku_City_Circuit', cat: 'Baku City Circuit' },
  singapore_2026: { wiki: 'Marina_Bay_Street_Circuit', cat: 'Marina Bay Street Circuit' },
  austin_2026: { wiki: 'Circuit_of_the_Americas', cat: 'Circuit of the Americas' },
  mexico_2026: { wiki: 'Autódromo_Hermanos_Rodríguez', cat: 'Autódromo Hermanos Rodríguez' },
  interlagos_2026: { wiki: 'Interlagos_Circuit', cat: 'Autódromo José Carlos Pace' },
  las_vegas_2026: { wiki: 'Las_Vegas_Grand_Prix', cat: 'Las Vegas Grand Prix' },
  qatar_2026: { wiki: 'Lusail_International_Circuit', cat: 'Losail International Circuit' },
  yas_marina_2026: { wiki: 'Yas_Marina_Circuit', cat: 'Yas Marina Circuit' },
  // 10 circuiti WEC & GT3 aggiunti
  imola_wec: { wiki: 'Imola_Circuit', cat: 'Autodromo Enzo e Dino Ferrari' },
  nurburgring_gp: { wiki: 'Nürburgring', cat: 'Nürburgring' },
  nurburgring_nordschleife: { wiki: 'Nürburgring', cat: 'Nordschleife' },
  le_mans_sarthe: { wiki: 'Circuit_de_la_Sarthe', cat: 'Circuit de la Sarthe' },
  bathurst_mount_panorama: { wiki: 'Mount_Panorama_Circuit', cat: 'Mount Panorama Circuit' },
  laguna_seca: { wiki: 'WeatherTech_Raceway_Laguna_Seca', cat: 'WeatherTech Raceway Laguna Seca' },
  daytona_road_course: { wiki: 'Daytona_International_Speedway', cat: 'Daytona International Speedway' },
  sebring_wec: { wiki: 'Sebring_International_Raceway', cat: 'Sebring International Raceway' },
  fuji_speedway: { wiki: 'Fuji_Speedway', cat: 'Fuji Speedway' },
  mugello: { wiki: 'Mugello_Circuit', cat: 'Autodromo internazionale del Mugello' },
};

const BAD_TITLE_RE =
  /(\.svg$|\.gif$|\.pdf$|\.tif$|logo|map|layout|diagram|chart|flag|coat_of_arms|icon|poster|ticket|stamp|helmet|portrait|podium|trophy|signature|schedule|timetable|calendar|standings|infographic|blueprint|schema|plan_|vector|emblem|banner|wordmark|driver_|interview|press_conference|selfie|merch|model_car|scale_model|lego|video_game|rfactor|assetto|gran_turismo|iracing|screenshot|render|signage|195[0-9]|196[0-9]|197[0-9]|198[0-9]|crash|ambulance|toilet|parking_ticket|food|bus_stop|track_|circuit_map|autodromo.*png|piantina|mappa|tracciato|config|en\.png|199[0-9]\.png|200[0-9]\.png)/i;

const GOOD_TITLE_RE =
  /(aerial|skysat|satellite|overview|panorama|panoramic|grandstand|pit|straight|grid|track|circuit|turn|corner|chicane|hairpin|bridge|tunnel|stadium|skyline|night|twilight|view|esse|eau_rouge|raidillon|parabolica|ascari|senna|castle|harbour|marina|dunes|banking|ferris|tower|foro_sol|ifema|sphere|start|finish|paddock|race|grand_prix|f1|formula)/i;

function scoreCandidate(title, info, fromWiki = false) {
  let score = fromWiki ? 22 : 0;
  const w = info.width || 0;
  const h = info.height || 0;
  const ar = w / Math.max(1, h);

  if (w >= 2400) score += 28;
  else if (w >= 1600) score += 22;
  else if (w >= 1200) score += 14;
  else score += 4;

  const arDiff = Math.abs(ar - 1.77);
  if (arDiff < 0.2) score += 24;
  else if (arDiff < 0.38) score += 16;
  else if (arDiff < 0.58) score += 8;
  else score -= 24;

  if (GOOD_TITLE_RE.test(title)) score += 18;
  if (/(2026|2025|2024|2023|2022|2021|2019|2018)/.test(title)) score += 12;
  if (/(aerial|skysat|satellite|panorama|overview|main_straight|pit_building|eau_rouge|foro_sol|harbour|castle|twilight|night)/i.test(title)) {
    score += 14;
  }
  return score;
}

function isUsable(title, info) {
  if (!info || !info.url) return false;
  if (!/image\/(jpeg|png|webp)/i.test(info.mime || '')) return false;
  if (BAD_TITLE_RE.test(title)) return false;
  const w = info.width || 0;
  const h = info.height || 0;
  if (w < 960 || h < 540) return false;
  const ar = w / h;
  if (ar < 1.18 || ar > 2.45) return false;
  return true;
}

function loadManifest() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveManifest(m) {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(m, null, 2));
}

async function fetchWithRetry(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.ok) return res;
    if ((res.status === 429 || res.status >= 500) && i < tries - 1) {
      await sleep(2500 * (i + 1));
      continue;
    }
    throw new Error(`HTTP ${res.status} for ${url.slice(0, 80)}`);
  }
}

async function getWikiImages(wikiTitle) {
  await sleep(600);
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&generator=images&gimlimit=25' +
    '&titles=' + encodeURIComponent(wikiTitle) +
    '&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1920&format=json&redirects=1';
  try {
    const res = await fetchWithRetry(url, 3);
    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {});
    return pages
      .map((p) => ({ title: p.title || '', info: p.imageinfo?.[0] }))
      .filter((c) => isUsable(c.title, c.info))
      .map((c) => ({
        ...c,
        url: (c.info.thumburl || c.info.url).split('?')[0],
        origUrl: c.info.url.split('?')[0],
        score: scoreCandidate(c.title, c.info, true),
      }))
      .sort((a, b) => b.score - a.score);
  } catch {
    return [];
  }
}

async function getCommonsCategoryImages(catName) {
  await sleep(700);
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtype=file&gcmlimit=45' +
    '&gcmtitle=' + encodeURIComponent(`Category:${catName}`) +
    '&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1920&format=json';
  try {
    const res = await fetchWithRetry(url, 3);
    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {});
    return pages
      .map((p) => ({ title: p.title || '', info: p.imageinfo?.[0] }))
      .filter((c) => isUsable(c.title, c.info))
      .map((c) => ({
        ...c,
        url: (c.info.thumburl || c.info.url).split('?')[0],
        origUrl: c.info.url.split('?')[0],
        score: scoreCandidate(c.title, c.info, false),
      }))
      .sort((a, b) => b.score - a.score);
  } catch {
    return [];
  }
}

async function downloadToWebp(imageUrl, outPath) {
  await sleep(350);
  const res = await fetchWithRetry(imageUrl, 3);
  const buf = Buffer.from(await res.arrayBuffer());
  await sharp(buf)
    .rotate()
    .resize(TARGET_W, TARGET_H, { fit: 'cover', position: 'centre' })
    .sharpen({ sigma: 0.45 })
    .webp({ quality: 84 })
    .toFile(outPath);
  return fs.statSync(outPath).size;
}

function seedAlreadyFetched(manifest) {
  const pre = {
    shanghai_2026: ['overview', 'pit_straight', 'sector_mid', 'sector_final'],
    suzuka_2026: ['overview', 'pit_straight', 'sector_mid', 'sector_final'],
    bahrain_2026: ['overview', 'pit_straight', 'sector_mid'],
    miami_2026: ['overview'],
  };
  for (const [id, shots] of Object.entries(pre)) {
    manifest[id] = manifest[id] || {};
    for (const s of shots) {
      const p = path.join(OUT_ROOT, id, `${s}.webp`);
      if (!manifest[id][s] && fs.existsSync(p) && fs.statSync(p).size > 110 * 1024) {
        manifest[id][s] = { title: 'seeded-prev-run', origUrl: `seeded:${id}:${s}`, bytes: fs.statSync(p).size };
      }
    }
  }
}

async function main() {
  const manifest = loadManifest();
  seedAlreadyFetched(manifest);
  saveManifest(manifest);

  for (const [trackId, cfg] of Object.entries(TRACKS)) {
    const dir = path.join(OUT_ROOT, trackId);
    fs.mkdirSync(dir, { recursive: true });
    manifest[trackId] = manifest[trackId] || {};

    const missing = SHOTS.filter((s) => !manifest[trackId][s] || !fs.existsSync(path.join(dir, `${s}.webp`)));
    if (missing.length === 0) {
      console.log(`[${trackId}] SKIP (4/4 reali già presenti)`);
      continue;
    }

    const used = new Set(Object.values(manifest[trackId]).map((x) => x.origUrl));
    const pool = await getWikiImages(cfg.wiki);

    // Se la pagina Wikipedia ha meno di 6 buone foto uniche, interroga anche la categoria Commons
    const uniqCheck = new Set(pool.map((c) => c.origUrl));
    if (uniqCheck.size < missing.length + 2) {
      const catPool = await getCommonsCategoryImages(cfg.cat);
      for (const c of catPool) {
        if (!uniqCheck.has(c.origUrl)) {
          uniqCheck.add(c.origUrl);
          pool.push(c);
        }
      }
    }

    // Preferisci viste aeree/panoramiche per lo slot "overview"
    const report = [];
    for (const shotKey of missing) {
      const outPath = path.join(dir, `${shotKey}.webp`);
      let ranked = [...pool].filter((c) => !used.has(c.origUrl));
      if (shotKey === 'overview') {
        ranked.sort((a, b) => {
          const aAe = /(aerial|skysat|satellite|panorama|overview|skydeck|harbour|skyline)/i.test(a.title) ? 100 : 0;
          const bAe = /(aerial|skysat|satellite|panorama|overview|skydeck|harbour|skyline)/i.test(b.title) ? 100 : 0;
          return (bAe + b.score) - (aAe + a.score);
        });
      } else if (shotKey === 'pit_straight') {
        ranked.sort((a, b) => {
          const aPit = /(pit|straight|grandstand|start|finish|grid|wing|paddock)/i.test(a.title) ? 80 : 0;
          const bPit = /(pit|straight|grandstand|start|finish|grid|wing|paddock)/i.test(b.title) ? 80 : 0;
          return (bPit + b.score) - (aPit + a.score);
        });
      } else {
        ranked.sort((a, b) => b.score - a.score);
      }

      let ok = false;
      for (const cand of ranked) {
        try {
          const bytes = await downloadToWebp(cand.url, outPath);
          used.add(cand.origUrl);
          manifest[trackId][shotKey] = {
            title: cand.title,
            origUrl: cand.origUrl,
            bytes,
            origW: cand.info.width,
            origH: cand.info.height,
          };
          saveManifest(manifest);
          report.push(`${shotKey}:OK(${Math.round(bytes / 1024)}KB)`);
          ok = true;
          break;
        } catch {
          // try next
        }
      }
      if (!ok) report.push(`${shotKey}:FAIL`);
    }
    console.log(`[${trackId}] ${report.join(' | ')}`);
  }
  console.log('DONE!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
