/**
 * Scarica e ottimizza in locale i ritratti ufficiali 2026 dei 22 piloti F1
 * da `https://sport.sky.it/formula-1/team-piloti` (con Rafael Câmara #50 in Haas al posto di Hirakawa/Ocon)
 * in `public/assets/drivers/<driverId>.webp` (440x560 WebP ad alta qualità con alpha preservata).
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { F1_2026_DRIVERS } from '../src/config/f1_2026_data.js';

const OUT_DIR = path.resolve('public', 'assets', 'drivers');
const TARGET_W = 440;
const TARGET_H = 560;

const SKY_BASE = 'https://static.sky.it/images/skysport/it/motori/formula-1/piloti/';

const SKY_SLUGS_BY_DRIVER_ID = {
  norris: 'lando-norris.png',
  piastri: 'oscar-piastri.png',
  leclerc: 'charles-leclerc.png',
  hamilton: 'lewis-hamilton.png',
  verstappen: 'max-verstappen.png',
  hadjar: 'isack-hadjar.png',
  russell: 'george-russell.png',
  antonelli: 'andrea-kimi-antonelli.png',
  alonso: 'fernando-alonso.png',
  stroll: 'lance-stroll.png',
  albon: 'alexander-albon.png',
  sainz: 'carlos-sainz-jr.png',
  gasly: 'pierre-gasly.png',
  colapinto: 'franco-colapinto.png',
  lawson: 'liam-lawson.png',
  lindblad: 'arvid-lindblad.png',
  camara: 'rafael-camara.png',
  bearman: 'oliver-bearman.png',
  hulkenberg: 'nico-hulkenberg.png',
  bortoleto: 'gabriel-bortoleto.png',
  perez: 'sergio-perez.png',
  bottas: 'valtteri-bottas.png',
};

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
  Accept: 'image/avif,image/webp,image/png,image/*,*/*;q=0.8',
  Referer: 'https://sport.sky.it/formula-1/team-piloti',
};

const F1_OFFICIAL_FALLBACK_BY_DRIVER_ID = {
  camara:
    'https://media.formula1.com/image/upload/c_lfill,w_900/q_auto/d_common:f1:2026:fallback:driver:2026fallbackdriverright.webp/v1740000000/common/f1/2026/haas/rafcam01/2026haasrafcam01right.webp',
};

const WIKI_FALLBACK_BY_DRIVER_ID = {
  camara: ['Rafael Câmara', 'Rafael Camara'],
};

async function fetchWikiImageUrl(titleCandidates) {
  for (const title of titleCandidates) {
    const apiUrl =
      'https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=original|thumbnail&pithumbsize=900&redirects=1&format=json&titles=' +
      encodeURIComponent(title);
    try {
      const res = await fetch(apiUrl, { headers: { 'User-Agent': 'GiocoF1-2026-AssetFetcher/1.0' } });
      if (!res.ok) continue;
      const json = await res.json();
      const pages = json?.query?.pages ? Object.values(json.query.pages) : [];
      for (const page of pages) {
        const src = page?.thumbnail?.source || page?.original?.source;
        if (src && !/\.svg(\?|$)/i.test(src)) {
          return src;
        }
      }
    } catch {
      // try next
    }
  }
  return null;
}

async function processDriver(driver) {
  const outPath = path.join(OUT_DIR, `${driver.id}.webp`);
  const slug = SKY_SLUGS_BY_DRIVER_ID[driver.id];
  const skyUrl = slug ? `${SKY_BASE}${slug}` : null;

  try {
    let imgRes = skyUrl ? await fetch(skyUrl, { headers: FETCH_HEADERS }) : null;
    let usedSource = slug || 'fallback';
    if (!imgRes || !imgRes.ok) {
      const wikiCandidates = WIKI_FALLBACK_BY_DRIVER_ID[driver.id] || [driver.name];
      const wikiUrl = await fetchWikiImageUrl(wikiCandidates);
      if (!wikiUrl) {
        return { id: driver.id, ok: false, reason: `HTTP ${imgRes?.status || 'N/A'} + no wiki fallback` };
      }
      imgRes = await fetch(wikiUrl, { headers: { 'User-Agent': 'GiocoF1-2026-AssetFetcher/1.0' } });
      usedSource = 'wikipedia:' + wikiCandidates[0];
      if (!imgRes.ok) {
        return { id: driver.id, ok: false, reason: `Wiki HTTP ${imgRes.status}` };
      }
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    const meta = await sharp(buf).metadata();
    const hasAlpha = Boolean(meta.hasAlpha);

    let pipeline = sharp(buf).rotate();
    if (hasAlpha) {
      pipeline = pipeline
        .trim({ threshold: 4 })
        .resize(TARGET_W, TARGET_H, {
          fit: 'contain',
          position: 'bottom',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        });
    } else {
      pipeline = pipeline.resize(TARGET_W, TARGET_H, {
        fit: 'cover',
        position: sharp.gravity.north,
      });
    }

    await pipeline.webp({ quality: 90, alphaQuality: 95 }).toFile(outPath);
    const stat = fs.statSync(outPath);
    return {
      id: driver.id,
      ok: true,
      bytes: stat.size,
      srcSize: `${meta.width}x${meta.height}`,
      hasAlpha,
      slug: usedSource,
    };
  } catch (err) {
    return { id: driver.id, ok: false, reason: err?.message || String(err) };
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  for (const driver of F1_2026_DRIVERS) {
    const res = await processDriver(driver);
    results.push(res);
    console.log(
      res.ok
        ? `OK   ${driver.id.padEnd(12)} <- ${res.slug.padEnd(28)} (${res.srcSize}, alpha=${res.hasAlpha}, ${Math.round(res.bytes / 1024)} KB)`
        : `FAIL ${driver.id.padEnd(12)} <- ${res.reason}`
    );
    await new Promise((r) => setTimeout(r, 80));
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} driver portraits saved.`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main();
