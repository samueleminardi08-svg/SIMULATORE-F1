/**
 * Captures 4 crisp in-game screenshots for each of the 24 F1 2026 circuits
 * directly from the running Vite dev server using headless Chrome CDP + sharp.
 *
 * Outputs:
 *   public/assets/tracks/<trackId>/overview.webp
 *   public/assets/tracks/<trackId>/pit_straight.webp
 *   public/assets/tracks/<trackId>/sector_mid.webp
 *   public/assets/tracks/<trackId>/sector_final.webp
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import sharp from 'sharp';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const CHROME_BIN = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME_BIN) throw new Error('Chrome/Edge executable not found.');

const PORT = 9223;
const TARGET_URL = 'http://localhost:5173/?capture=1';
const OUT_ROOT = path.resolve('public/assets/tracks');
const SHOTS = ['overview', 'pit_straight', 'sector_mid', 'sector_final'];
const USER_DATA_DIR = path.join(os.tmpdir(), 'f1_chrome_capture_profile');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
  close() {
    this.ws.close();
  }
}

async function waitForDevTools() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      if (res.ok) return await res.json();
    } catch {}
    await sleep(250);
  }
  throw new Error('CDP endpoint did not start in time.');
}

async function main() {
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });

  console.log('[capture] Launching headless Chrome:', CHROME_BIN);
  const chrome = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--window-size=1280,720',
      '--disable-gpu-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-first-run',
      '--no-default-browser-check',
      TARGET_URL,
    ],
    { stdio: 'ignore' }
  );

  let client = null;
  try {
    const targets = await waitForDevTools();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) throw new Error('No page target found.');

    client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('[capture] Waiting for window.__f1Capture...');
    let ready = false;
    for (let i = 0; i < 120; i++) {
      ready = await client.eval('Boolean(window.__f1Capture)');
      if (ready) break;
      await sleep(500);
    }
    if (!ready) throw new Error('window.__f1Capture did not initialize within 60s.');

    const tracks = await client.eval('window.__f1Capture.listTracks()');
    console.log(`[capture] Found ${tracks.length} tracks. Starting capture...`);

    const onlyArg = process.argv.slice(2).filter(Boolean);
    const selectedTracks = onlyArg.length > 0
      ? tracks.filter((t) => onlyArg.includes(t.id))
      : tracks;

    for (let ti = 0; ti < selectedTracks.length; ti++) {
      const track = selectedTracks[ti];
      const trackDir = path.join(OUT_ROOT, track.id);
      fs.mkdirSync(trackDir, { recursive: true });

      const t0 = Date.now();
      await client.eval(`window.__f1Capture.loadFullTrack(${JSON.stringify(track.id)})`);

      for (const shot of SHOTS) {
        const dataUrl = await client.eval(`window.__f1Capture.renderShotDataUrl(${JSON.stringify(shot)})`);
        const b64 = dataUrl.split(',')[1];
        const pngBuf = Buffer.from(b64, 'base64');
        const outFile = path.join(trackDir, `${shot}.webp`);
        await sharp(pngBuf)
          .resize(1280, 720, { fit: 'cover' })
          .webp({ quality: 82, effort: 4 })
          .toFile(outFile);
      }

      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`[${ti + 1}/${selectedTracks.length}] ${track.id} (${elapsed}s) -> 4 WebP photos`);
    }

    console.log('[capture] DONE! All track photos saved in public/assets/tracks/');
  } finally {
    try { client?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    await sleep(300);
    try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[capture] ERROR:', err);
  process.exit(1);
});
