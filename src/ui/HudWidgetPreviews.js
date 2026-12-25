/**
 * Miniature SVG offline per l'elenco visuale dei 20 widget nell'Editor HUD.
 * Ogni anteprima usa viewBox="0 0 120 68" e rispecchia colori/geometria reali del widget in gioco.
 */

const PREVIEWS = {
  timing_tower: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="28" y="3" width="64" height="62" rx="4" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <rect x="31" y="6" width="58" height="10" rx="2" fill="#e10600"/>
      <rect x="35" y="9" width="24" height="4" rx="1" fill="#fff" opacity="0.9"/>
      <rect x="66" y="9" width="18" height="4" rx="1" fill="#fde047" opacity="0.9"/>
      <rect x="31" y="19" width="28" height="6" rx="1.5" fill="#16a34a" opacity="0.85"/>
      <rect x="61" y="19" width="28" height="6" rx="1.5" fill="#9333ea" opacity="0.85"/>
      <rect x="31" y="28" width="58" height="5" rx="1" fill="#1e293b"/>
      <rect x="31" y="28" width="4" height="5" rx="0.5" fill="#e10600"/>
      <rect x="38" y="29.5" width="18" height="2" rx="0.5" fill="#f8fafc"/>
      <rect x="70" y="29.5" width="16" height="2" rx="0.5" fill="#38bdf8"/>
      <rect x="31" y="35" width="58" height="5" rx="1" fill="#f8fafc" opacity="0.95"/>
      <rect x="31" y="35" width="4" height="5" rx="0.5" fill="#2563eb"/>
      <rect x="38" y="36.5" width="20" height="2" rx="0.5" fill="#0f172a"/>
      <rect x="70" y="36.5" width="16" height="2" rx="0.5" fill="#16a34a"/>
      <rect x="31" y="42" width="58" height="5" rx="1" fill="#1e293b"/>
      <rect x="31" y="42" width="4" height="5" rx="0.5" fill="#f97316"/>
      <rect x="38" y="43.5" width="16" height="2" rx="0.5" fill="#cbd5e1"/>
      <rect x="70" y="43.5" width="16" height="2" rx="0.5" fill="#94a3b8"/>
      <rect x="31" y="49" width="58" height="5" rx="1" fill="#1e293b"/>
      <rect x="31" y="49" width="4" height="5" rx="0.5" fill="#22c55e"/>
      <rect x="38" y="50.5" width="19" height="2" rx="0.5" fill="#cbd5e1"/>
      <rect x="70" y="50.5" width="16" height="2" rx="0.5" fill="#94a3b8"/>
      <rect x="31" y="56" width="58" height="5" rx="1" fill="#1e293b"/>
      <rect x="31" y="56" width="4" height="5" rx="0.5" fill="#06b6d4"/>
      <rect x="38" y="57.5" width="15" height="2" rx="0.5" fill="#cbd5e1"/>
      <rect x="70" y="57.5" width="16" height="2" rx="0.5" fill="#94a3b8"/>
    </svg>
  `,

  minimal_pill: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="10" y="21" width="100" height="26" rx="13" fill="#090d18" stroke="#38bdf8" stroke-opacity="0.5" stroke-width="1.2"/>
      <text x="27" y="38.5" font-family="sans-serif" font-size="13" font-weight="800" fill="#f8fafc" text-anchor="middle">P1</text>
      <line x1="44" y1="27" x2="44" y2="41" stroke="#334155" stroke-width="1"/>
      <text x="61" y="37.5" font-family="sans-serif" font-size="10" font-weight="700" fill="#cbd5e1" text-anchor="middle">L 4/10</text>
      <line x1="78" y1="27" x2="78" y2="41" stroke="#334155" stroke-width="1"/>
      <text x="95" y="37.5" font-family="sans-serif" font-size="9.5" font-weight="800" fill="#4ade80" text-anchor="middle">-0.24</text>
    </svg>
  `,

  track_map: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="18" y="4" width="84" height="60" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <path d="M35 48 L35 28 Q35 16 49 16 L66 16 Q76 16 74 26 L68 35 Q66 42 78 44 Q90 46 86 52 Q82 56 46 54 Q35 54 35 48 Z"
            fill="none" stroke="#94a3b8" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M35 48 L35 28 Q35 16 49 16 L62 16" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M62 16 L66 16 Q76 16 74 26 L68 35" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M68 35 Q66 42 78 44 Q90 46 86 52 Q82 56 46 54" fill="none" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="49" cy="16" r="3.4" fill="#ef4444" stroke="#fff" stroke-width="1"/>
      <circle cx="78" cy="44" r="2.2" fill="#38bdf8"/>
      <circle cx="35" cy="36" r="2.2" fill="#f8fafc"/>
    </svg>
  `,

  wind_map: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="18" y="4" width="84" height="60" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <path d="M36 47 L38 24 Q42 15 58 17 L76 22 Q86 27 80 41 Q75 51 48 52 Z"
            fill="none" stroke="#475569" stroke-width="2.6" stroke-linejoin="round"/>
      <g stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round">
        <line x1="28" y1="15" x2="42" y2="23"/>
        <polyline points="38,23 42,23 40,19" fill="none"/>
        <line x1="58" y1="12" x2="72" y2="20"/>
        <polyline points="68,20 72,20 70,16" fill="none"/>
        <line x1="34" y1="40" x2="48" y2="48"/>
        <polyline points="44,48 48,48 46,44" fill="none"/>
        <line x1="66" y1="36" x2="80" y2="44"/>
        <polyline points="76,44 80,44 78,40" fill="none"/>
      </g>
    </svg>
  `,

  pit_map: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="12" y="8" width="96" height="52" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <line x1="18" y1="26" x2="102" y2="26" stroke="#64748b" stroke-width="6" stroke-linecap="round"/>
      <path d="M26 26 Q34 45 48 45 L72 45 Q86 45 94 26" fill="none" stroke="#facc15" stroke-width="3" stroke-linecap="round"/>
      <rect x="46" y="38" width="8" height="4" rx="1" fill="#38bdf8"/>
      <rect x="57" y="38" width="8" height="4" rx="1" fill="#ef4444"/>
      <rect x="68" y="38" width="8" height="4" rx="1" fill="#22c55e"/>
      <text x="60" y="19" font-family="sans-serif" font-size="8" font-weight="800" fill="#facc15" text-anchor="middle" letter-spacing="1.2">PIT LANE</text>
    </svg>
  `,

  tyre_perf: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="20" y="4" width="80" height="60" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <!-- Tiny car silhouette -->
      <path d="M56 12 L64 12 L66 24 L69 36 L67 52 L53 52 L51 36 L54 24 Z" fill="#1e293b" stroke="#64748b" stroke-width="1"/>
      <!-- 4 tyres -->
      <rect x="33" y="11" width="12" height="19" rx="3" fill="#22c55e"/>
      <rect x="75" y="11" width="12" height="19" rx="3" fill="#22c55e"/>
      <rect x="33" y="37" width="12" height="19" rx="3" fill="#facc15"/>
      <rect x="75" y="37" width="12" height="19" rx="3" fill="#22c55e"/>
      <text x="39" y="23" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#04070e" text-anchor="middle">94</text>
      <text x="81" y="23" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#04070e" text-anchor="middle">96</text>
      <text x="39" y="49" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#04070e" text-anchor="middle">88</text>
      <text x="81" y="49" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#04070e" text-anchor="middle">91</text>
    </svg>
  `,

  input_trace: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="8" y="10" width="104" height="48" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <line x1="12" y1="34" x2="108" y2="34" stroke="#1e293b" stroke-width="1" stroke-dasharray="2 2"/>
      <polyline points="12,50 28,50 34,20 56,20 64,50 82,50 90,22 108,22" fill="none" stroke="#22c55e" stroke-width="2.2" stroke-linejoin="round"/>
      <polyline points="12,50 56,50 62,24 72,24 78,50 108,50" fill="none" stroke="#ef4444" stroke-width="2" stroke-linejoin="round"/>
      <polyline points="12,34 40,34 50,24 68,44 82,34 108,34" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
  `,

  bottom_bar: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="18" width="108" height="32" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <rect x="10" y="22" width="100" height="4" rx="1.5" fill="#1e293b"/>
      <rect x="10" y="22" width="38" height="4" rx="1.5" fill="#22c55e"/>
      <rect x="49" y="22" width="24" height="4" rx="1.5" fill="#ef4444"/>
      <rect x="74" y="22" width="16" height="4" rx="1.5" fill="#38bdf8"/>
      <rect x="12" y="30" width="16" height="15" rx="3" fill="#e10600"/>
      <text x="20" y="42" font-family="sans-serif" font-size="11" font-weight="800" fill="#fff" text-anchor="middle">7</text>
      <text x="52" y="42" font-family="sans-serif" font-size="13" font-weight="800" fill="#f8fafc" text-anchor="middle">312</text>
      <text x="71" y="41" font-family="sans-serif" font-size="6.5" font-weight="700" fill="#38bdf8">KM/H</text>
      <rect x="92" y="31" width="16" height="13" rx="2.5" fill="#1e293b"/>
      <text x="100" y="40.5" font-family="sans-serif" font-size="7" font-weight="800" fill="#4ade80" text-anchor="middle">S1</text>
    </svg>
  `,

  halo_hud: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 52 Q60 12 108 52" fill="none" stroke="#1e293b" stroke-width="14" stroke-linecap="round"/>
      <path d="M12 52 Q60 12 108 52" fill="none" stroke="#334155" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M22 44 Q38 31 50 28" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round"/>
      <path d="M70 28 Q84 32 98 44" fill="none" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/>
      <circle cx="60" cy="34" r="14" fill="#090d18" stroke="#38bdf8" stroke-width="1.8"/>
      <text x="60" y="37" font-family="sans-serif" font-size="11" font-weight="800" fill="#fff" text-anchor="middle">284</text>
      <text x="60" y="43.5" font-family="sans-serif" font-size="5" font-weight="700" fill="#38bdf8" text-anchor="middle">KM/H</text>
      <text x="26" y="55" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#cbd5e1">LEC</text>
      <text x="90" y="55" font-family="sans-serif" font-size="7" font-weight="800" fill="#facc15">G6</text>
    </svg>
  `,

  timing_cards: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="14" y="12" width="92" height="44" rx="6" fill="#090d18" stroke="#475569" stroke-width="1"/>
      <rect x="18" y="16" width="84" height="11" rx="2" fill="#1e293b"/>
      <text x="24" y="24.5" font-family="sans-serif" font-size="8" font-weight="800" fill="#facc15">16</text>
      <text x="38" y="24.5" font-family="sans-serif" font-size="7.5" font-weight="800" fill="#f8fafc">LECLERC</text>
      <circle cx="94" cy="21.5" r="4" fill="#ef4444"/>
      <text x="54" y="40" font-family="sans-serif" font-size="11.5" font-weight="800" fill="#fff" text-anchor="middle">1:18.420</text>
      <text x="93" y="40" font-family="sans-serif" font-size="7.5" font-weight="800" fill="#4ade80" text-anchor="middle">-0.18</text>
      <rect x="18" y="45" width="26" height="6" rx="1.5" fill="#16a34a"/>
      <rect x="47" y="45" width="26" height="6" rx="1.5" fill="#9333ea"/>
      <rect x="76" y="45" width="26" height="6" rx="1.5" fill="#eab308"/>
    </svg>
  `,

  pit_strategy: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="18" width="108" height="32" rx="6" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <rect x="12" y="24" width="32" height="20" rx="4" fill="#1e293b" stroke="#facc15" stroke-width="1.2"/>
      <text x="28" y="37" font-family="sans-serif" font-size="8.5" font-weight="800" fill="#facc15" text-anchor="middle">BOX</text>
      <circle cx="57" cy="34" r="7.5" fill="none" stroke="#ef4444" stroke-width="2.2"/>
      <text x="57" y="36.8" font-family="sans-serif" font-size="8" font-weight="800" fill="#ef4444" text-anchor="middle">S</text>
      <circle cx="74" cy="34" r="7.5" fill="#facc15" stroke="#facc15" stroke-width="2"/>
      <text x="74" y="36.8" font-family="sans-serif" font-size="8" font-weight="800" fill="#04070e" text-anchor="middle">M</text>
      <circle cx="91" cy="34" r="7.5" fill="none" stroke="#f8fafc" stroke-width="2.2"/>
      <text x="91" y="36.8" font-family="sans-serif" font-size="8" font-weight="800" fill="#f8fafc" text-anchor="middle">H</text>
      <circle cx="106" cy="34" r="6" fill="none" stroke="#38bdf8" stroke-width="2"/>
      <text x="106" y="36.5" font-family="sans-serif" font-size="6.8" font-weight="800" fill="#38bdf8" text-anchor="middle">W</text>
    </svg>
  `,

  speed_gear: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="14" y="8" width="92" height="52" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <rect x="22" y="14" width="12" height="5" rx="1.2" fill="#22c55e"/>
      <rect x="36" y="14" width="12" height="5" rx="1.2" fill="#22c55e"/>
      <rect x="50" y="14" width="12" height="5" rx="1.2" fill="#ef4444"/>
      <rect x="64" y="14" width="12" height="5" rx="1.2" fill="#ef4444"/>
      <rect x="78" y="14" width="12" height="5" rx="1.2" fill="#a855f7"/>
      <rect x="92" y="14" width="7" height="5" rx="1.2" fill="#a855f7" opacity="0.4"/>
      <rect x="22" y="25" width="24" height="27" rx="5" fill="#e10600"/>
      <text x="34" y="45" font-family="sans-serif" font-size="18" font-weight="800" fill="#fff" text-anchor="middle">6</text>
      <text x="76" y="42" font-family="sans-serif" font-size="20" font-weight="800" fill="#f8fafc" text-anchor="middle">298</text>
      <text x="76" y="51.5" font-family="sans-serif" font-size="7" font-weight="700" fill="#38bdf8" text-anchor="middle" letter-spacing="1">KM/H</text>
    </svg>
  `,

  g_force: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="24" y="4" width="72" height="60" rx="8" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <circle cx="60" cy="34" r="22" fill="#0f172a" stroke="#38bdf8" stroke-opacity="0.6" stroke-width="1.5"/>
      <circle cx="60" cy="34" r="11" fill="none" stroke="#64748b" stroke-width="1" stroke-dasharray="2 2"/>
      <line x1="38" y1="34" x2="82" y2="34" stroke="#334155" stroke-width="1"/>
      <line x1="60" y1="12" x2="60" y2="56" stroke="#334155" stroke-width="1"/>
      <line x1="60" y1="34" x2="72" y2="25" stroke="#38bdf8" stroke-opacity="0.5" stroke-width="1.8"/>
      <circle cx="72" cy="25" r="4.5" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.2"/>
    </svg>
  `,

  pedals_live: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="22" y="4" width="76" height="60" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <!-- Brake -->
      <rect x="38" y="11" width="14" height="36" rx="3" fill="#0f172a" stroke="#475569" stroke-width="1"/>
      <rect x="39.5" y="27" width="11" height="19" rx="2" fill="#ef4444"/>
      <!-- Throttle -->
      <rect x="68" y="11" width="14" height="36" rx="3" fill="#0f172a" stroke="#475569" stroke-width="1"/>
      <rect x="69.5" y="15" width="11" height="31" rx="2" fill="#22c55e"/>
      <!-- Steer bar -->
      <rect x="34" y="54" width="52" height="4" rx="2" fill="#334155"/>
      <circle cx="70" cy="56" r="4" fill="#38bdf8"/>
    </svg>
  `,

  lap_delta: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="10" y="10" width="100" height="48" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <text x="42" y="30" font-family="sans-serif" font-size="11.5" font-weight="800" fill="#f8fafc" text-anchor="middle">1:24.38</text>
      <text x="86" y="30" font-family="sans-serif" font-size="11.5" font-weight="800" fill="#4ade80" text-anchor="middle">-0.25</text>
      <rect x="18" y="37" width="84" height="6" rx="3" fill="#1e293b"/>
      <rect x="32" y="37" width="28" height="6" rx="2" fill="#22c55e"/>
      <line x1="60" y1="35" x2="60" y2="45" stroke="#fff" stroke-width="1.5"/>
      <text x="16" y="52" font-family="sans-serif" font-size="5.8" font-weight="700" fill="#94a3b8">L 1:24.91</text>
      <text x="104" y="52" font-family="sans-serif" font-size="5.8" font-weight="700" fill="#c084fc" text-anchor="end">B 1:24.10</text>
    </svg>
  `,

  sectors_strip: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="16" width="108" height="36" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <rect x="11" y="21" width="30" height="26" rx="4" fill="#1e293b"/>
      <rect x="11" y="43" width="30" height="4" rx="1" fill="#a855f7"/>
      <text x="26" y="31" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#94a3b8" text-anchor="middle">S1</text>
      <text x="26" y="40" font-family="sans-serif" font-size="8" font-weight="800" fill="#fff" text-anchor="middle">26.4</text>

      <rect x="45" y="21" width="30" height="26" rx="4" fill="#1e293b"/>
      <rect x="45" y="43" width="30" height="4" rx="1" fill="#22c55e"/>
      <text x="60" y="31" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#94a3b8" text-anchor="middle">S2</text>
      <text x="60" y="40" font-family="sans-serif" font-size="8" font-weight="800" fill="#fff" text-anchor="middle">31.8</text>

      <rect x="79" y="21" width="30" height="26" rx="4" fill="#1e293b"/>
      <rect x="79" y="43" width="30" height="4" rx="1" fill="#facc15"/>
      <text x="94" y="31" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#94a3b8" text-anchor="middle">S3</text>
      <text x="94" y="40" font-family="sans-serif" font-size="8" font-weight="800" fill="#fff" text-anchor="middle">25.9</text>
    </svg>
  `,

  micro_sectors: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="14" width="108" height="40" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <text x="27" y="25" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#94a3b8" text-anchor="middle">S1</text>
      <text x="60" y="25" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#94a3b8" text-anchor="middle">S2</text>
      <text x="93" y="25" font-family="sans-serif" font-size="6.5" font-weight="800" fill="#94a3b8" text-anchor="middle">S3</text>
      <!-- S1 micro-sectors -->
      <rect x="12" y="30" width="5" height="9" rx="1" fill="#22c55e"/>
      <rect x="18" y="30" width="5" height="9" rx="1" fill="#a855f7"/>
      <rect x="24" y="30" width="5" height="9" rx="1" fill="#a855f7"/>
      <rect x="30" y="30" width="5" height="9" rx="1" fill="#22c55e"/>
      <rect x="36" y="30" width="5" height="9" rx="1" fill="#facc15"/>
      <!-- S2 micro-sectors -->
      <rect x="45" y="30" width="5" height="9" rx="1" fill="#22c55e"/>
      <rect x="51" y="30" width="5" height="9" rx="1" fill="#22c55e"/>
      <rect x="57" y="30" width="5" height="9" rx="1" fill="#a855f7"/>
      <rect x="63" y="30" width="5" height="9" rx="1" fill="#facc15"/>
      <rect x="69" y="30" width="5" height="9" rx="1" fill="#facc15"/>
      <!-- S3 micro-sectors -->
      <rect x="78" y="30" width="5" height="9" rx="1" fill="#38bdf8"/>
      <rect x="84" y="30" width="5" height="9" rx="1" fill="#334155"/>
      <rect x="90" y="30" width="5" height="9" rx="1" fill="#334155"/>
      <rect x="96" y="30" width="5" height="9" rx="1" fill="#334155"/>
      <rect x="102" y="30" width="5" height="9" rx="1" fill="#334155"/>
      <text x="27" y="48" font-family="sans-serif" font-size="5" font-weight="700" fill="#a855f7" text-anchor="middle">● REC</text>
      <text x="60" y="48" font-family="sans-serif" font-size="5" font-weight="700" fill="#22c55e" text-anchor="middle">● PB</text>
      <text x="93" y="48" font-family="sans-serif" font-size="5" font-weight="700" fill="#facc15" text-anchor="middle">● SLOW</text>
    </svg>
  `,

  electronics_status: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="10" y="10" width="100" height="48" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <rect x="16" y="18" width="40" height="14" rx="4" fill="#f59e0b"/>
      <text x="36" y="28" font-family="sans-serif" font-size="8" font-weight="800" fill="#04070e" text-anchor="middle">ABS</text>
      <rect x="62" y="18" width="42" height="14" rx="4" fill="#0ea5e9"/>
      <text x="83" y="28" font-family="sans-serif" font-size="8" font-weight="800" fill="#04070e" text-anchor="middle">TC</text>
      <rect x="16" y="37" width="42" height="14" rx="4" fill="#1e293b" stroke="#38bdf8" stroke-opacity="0.6"/>
      <text x="37" y="47" font-family="sans-serif" font-size="7.5" font-weight="800" fill="#38bdf8" text-anchor="middle">DF 420</text>
      <rect x="64" y="37" width="40" height="14" rx="4" fill="#dc2626"/>
      <text x="84" y="47" font-family="sans-serif" font-size="7.5" font-weight="800" fill="#fff" text-anchor="middle">LOCK</text>
    </svg>
  `,

  position_lap: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="12" y="12" width="96" height="44" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <text x="34" y="42" font-family="sans-serif" font-size="22" font-weight="800" fill="#f8fafc" text-anchor="middle">P3</text>
      <text x="53" y="41" font-family="sans-serif" font-size="10" font-weight="700" fill="#94a3b8">/22</text>
      <line x1="68" y1="20" x2="68" y2="48" stroke="#334155" stroke-width="1"/>
      <text x="88" y="32" font-family="sans-serif" font-size="10.5" font-weight="800" fill="#f8fafc" text-anchor="middle">G 8/10</text>
      <text x="88" y="44" font-family="sans-serif" font-size="8" font-weight="700" fill="#facc15" text-anchor="middle">-2 GIRI</text>
    </svg>
  `,

  wind_compact: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="14" y="12" width="92" height="44" rx="7" fill="#090d18" stroke="#334155" stroke-width="1"/>
      <circle cx="40" cy="34" r="15" fill="#0f172a" stroke="#38bdf8" stroke-width="1.6"/>
      <g transform="translate(40 34) rotate(-35)">
        <line x1="-8" y1="0" x2="7" y2="0" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round"/>
        <polygon points="9,0 2,-4.5 2,4.5" fill="#38bdf8"/>
      </g>
      <text x="64" y="32" font-family="sans-serif" font-size="12" font-weight="800" fill="#f8fafc">14</text>
      <text x="80" y="32" font-family="sans-serif" font-size="7" font-weight="700" fill="#38bdf8">KM/H</text>
      <text x="64" y="44" font-family="sans-serif" font-size="8" font-weight="700" fill="#94a3b8" letter-spacing="1">NO</text>
    </svg>
  `,

  custom_metrics: () => `
    <svg viewBox="0 0 120 68" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="10" y="6" width="100" height="56" rx="7" fill="#090d18" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="1"/>
      <rect x="16" y="12" width="41" height="20" rx="3" fill="#1e293b"/>
      <text x="36.5" y="20" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#94a3b8" text-anchor="middle">KM/H</text>
      <text x="36.5" y="29" font-family="sans-serif" font-size="9" font-weight="800" fill="#f8fafc" text-anchor="middle">284</text>

      <rect x="63" y="12" width="41" height="20" rx="3" fill="#1e293b"/>
      <text x="83.5" y="20" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#94a3b8" text-anchor="middle">CARICO</text>
      <text x="83.5" y="29" font-family="sans-serif" font-size="9" font-weight="800" fill="#38bdf8" text-anchor="middle">420</text>

      <rect x="16" y="36" width="41" height="20" rx="3" fill="#1e293b"/>
      <text x="36.5" y="44" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#94a3b8" text-anchor="middle">GOM °C</text>
      <text x="36.5" y="53" font-family="sans-serif" font-size="9" font-weight="800" fill="#4ade80" text-anchor="middle">96°</text>

      <rect x="63" y="36" width="41" height="20" rx="3" fill="#1e293b"/>
      <text x="83.5" y="44" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#94a3b8" text-anchor="middle">DELTA</text>
      <text x="83.5" y="53" font-family="sans-serif" font-size="9" font-weight="800" fill="#facc15" text-anchor="middle">-0.14</text>
    </svg>
  `,
};

export function getWidgetPreviewSvg(type) {
  const fn = PREVIEWS[type];
  if (fn) return fn();
  return PREVIEWS.custom_metrics();
}
