/**
 * Scarica e ottimizza in locale i ritratti dei 22 piloti ufficiali F1 2026
 * in `public/assets/drivers/<driverId>.webp` (360x450 portrait webp via Sharp).
 * Esegue da Wikipedia REST / MediaWiki API con User-Agent esplicito e verifica qualità.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { F1_2026_DRIVERS } from '../src/config/f1_2026_data.js';

const OUT_DIR = path.resolve('public', 'assets', 'drivers');
const TARGET_W = 360;
const TARGET_H = 450;

const WIKI_TITLES_BY_DRIVER_ID = {
  norris: ['Lando Norris'],
  piastri: ['Oscar Piastri'],
  leclerc: ['Charles Leclerc'],
  hamilton: ['Lewis Hamilton'],
  verstappen: ['Max Verstappen'],
  hadjar: ['Isack Hadjar'],
  russell: ['George Russell (racing driver)'],
  antonelli: ['Andrea Kimi Antonelli', 'Kimi Antonelli'],
  alonso: ['Fernando Alonso'],
  stroll: ['Lance Stroll'],
  albon: ['Alex Albon', 'Alexander Albon'],
  sainz: ['Carlos Sainz Jr.'],
  gasly: ['Pierre Gasly'],
  colapinto: ['Franco Colapinto'],
  lawson: ['Liam Lawson'],
  lindblad: ['Arvid Lindblad'],
  ocon: ['Esteban Ocon'],
  bearman: ['Oliver Bearman'],
  hulkenberg: ['Nico Hülkenberg'],
  bortoleto: ['Gabriel Bortoleto'],
  perez: ['Sergio Pérez', 'Sergio Perez'],
  bottas: ['Valtteri Bottas'],
};

const FETCH_HEADERS = {
  'User-Agent': 'GiocoF1-2026-AssetFetcher/1.0 (https://github.com)',
  Accept: 'application/json,image/*',
};

async function fetchWikiImageUrl(titleCandidates) {
  for (const title of titleCandidates) {
    const apiUrl =
      'https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=original|thumbnail&pithumbsize=900&redirects=1&format=json&titles=' +
      encodeURIComponent(title);
    try {
      const res = await fetch(apiUrl, { headers: FETCH_HEADERS });
      if (!res.ok) continue;
      const json = await res.json();
      const pages = json?.query?.pages ? Object.values(json.query.pages) : [];
      for (const page of pages) {
        const src = page?.thumbnail?.source || page?.original?.source;
        if (src && !/\.svg(\?|$)/i.test(src)) {
          return { src, title };
        }
      }
    } catch {
      // Try next title candidate
    }
  }
  return null;
}

async function processDriver(driver) {
  const outPath = path.join(OUT_DIR, `${driver.id}.webp`);
  const candidates = WIKI_TITLES_BY_DRIVER_ID[driver.id] || [driver.name];
  const found = await fetchWikiImageUrl(candidates);
  if (!found) {
    return { id: driver.id, ok: false, reason: 'No image found on Wikipedia' };
  }

  try {
    const imgRes = await fetch(found.src, { headers: FETCH_HEADERS });
    if (!imgRes.ok) {
      return { id: driver.id, ok: false, reason: `HTTP ${imgRes.status}` };
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    await sharp(buf)
      .rotate()
      .resize(TARGET_W, TARGET_H, {
        fit: 'cover',
        position: sharp.gravity.north,
      })
      .webp({ quality: 88 })
      .toFile(outPath);

    const stat = fs.statSync(outPath);
    return { id: driver.id, ok: true, bytes: stat.size, sourceTitle: found.title };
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
        ? `OK   ${driver.id.padEnd(12)} <- ${res.sourceTitle} (${Math.round(res.bytes / 1024)} KB)`
        : `FAIL ${driver.id.padEnd(12)} <- ${res.reason}`
    );
    await new Promise((r) => setTimeout(r, 120));
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} driver portraits saved.`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main();
