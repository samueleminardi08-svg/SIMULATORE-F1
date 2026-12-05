# Graph Report - GIOCO F1  (2026-12-03)

## Corpus Check
- 145 files · ~262,174 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 57 file(s) not represented in the graph (top: .glb 42, .hdr 11, (none) 2)
- WARNING: 57 of 248 files seen (23%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 2188 nodes · 5785 edges · 123 communities (111 shown, 12 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 614 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c1375352`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Graphify Knowledge Graph Rules
- Prompt per Antigravity — Gioco di F1 realistico (web app 3D)
- package.json
- MenuManager
- CarModel3D.js
- index.js
- SceneManager.js
- DriverModel3D.js
- main.js
- test_track.js
- TrackBuilder.js
- ha
- DynamicRacingLine
- Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica
- CareerStorage.js
- draco_wasm_wrapper.js
- ma
- Ka
- keybindings.js
- draco_decoder.js
- c
- AssetManager3D
- RoomManager
- BotController.js
- fetch-cc0-assets.mjs
- createWasm
- ExceptionInfo
- WorldState
- GarageScene3D
- import-and-optimize-glbs.mjs
- Barrel_01
- nature
- constants.js
- PitLaneManager.js
- normalizePhysicsSettings
- LoadingScreenManager.js
- callRuntimeCallbacks
- PitGuideOverlay3D
- CameraController
- manifest.json
- TrackProps3D.js
- verify-step5-drivers.mjs
- trophies
- initGame
- queryTrackSurface
- createF1CarMesh
- c
- prompt-traiettorie.md
- hdri
- 4. Workflow Operativo (tutto in un colpo)
- ModalManager
- textures
- .render
- PitLaneGeometry.js
- Importazione Modelli Sketchfab (Drop-in Automatico)
- build_f1_trophies.py
- ferrari
- WeatherAndTireFx
- TrophyMuseumScene3D
- grass_004
- generate_f1_2026_tracks.mjs
- aston_martin
- emscripten_realloc_buffer
- intArrayFromString
- TrackFloodlights
- models
- UiTheme.js
- CarPhysics.js
- Proposed Changes (Step-by-Step)
- fia_wdc
- build-custom-asphalt-pbr.mjs
- Crediti e Licenze Asset 3D
- Richiesta Pianificazione — PIANO PRE STEP 4
- QualifyingManager.js
- main
- CarLiveryAndNumbers.js
- prompt-modifiche-finali.md
- TrophyMuseumScene3D.js
- driver_f1
- Catalogo Verificato degli Asset 3D Trovati
- security_camera_01
- prompt-correzione-mani.md
- cars
- verify-step4-cars.mjs
- GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)
- palm_tree
- cadillac
- fetch-real-racelines.mjs
- scripts
- metal_tool_chest
- PitLaneMapHud
- PIANO A — Upgrade Asset 3D Ad Alta Risoluzione (Monoposto 2026, Piloti, Natura, Piste PBR, Garage 3D & Pit Lane/Box 24 Piste)
- GraphicsDebugPane.js
- MenuManager.js
- mountRiggedGloveFromTemplate
- PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*
- prompt-modifiche-random.md
- gravelly_sand
- audi
- gp_chalice
- haas
- mclaren
- mercedes
- racing_bulls
- red_bull
- williams
- power_box_01
- gp_classic
- gp_modern
- street_lamp_01
- concrete_wall_007
- gp_monaco
- pirelli_pole
- GameLoop
- coast_sand_01
- concrete_floor_painted
- metal_plate
- SceneManager

## God Nodes (most connected - your core abstractions)
1. `ha()` - 234 edges
2. `ja()` - 144 edges
3. `initGame()` - 110 edges
4. `Ka()` - 94 edges
5. `v()` - 79 edges
6. `Na()` - 61 edges
7. `SceneManager` - 57 edges
8. `MenuManager` - 56 edges
9. `HudOverlay` - 52 edges
10. `c()` - 50 edges

## Surprising Connections (you probably didn't know these)
- `6. Regole d'Oro & Vincoli per Claude / Agenti` --references--> `AssetManager3D`  [INFERRED]
  README.md → src/rendering/AssetManager3D.js
- `[NEW] `src/tracks/TrackProps3D.js` & [MODIFY] `src/tracks/TrackBuilder.js`` --references--> `queryTrackSurface()`  [INFERRED]
  docs/PIANO_A.md → src/tracks/TrackSurface.js
- `2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`)` --references--> `mountRiggedGloveFromTemplate()`  [INFERRED]
  PROMPT/prompt-correzione-mani-2.md → src/cars/DriverModel3D.js
- `Cartella `src/`` --references--> `HudOverlay`  [INFERRED]
  README.md → src/ui/HudOverlay.js
- `Cartella `src/`` --references--> `SceneManager`  [INFERRED]
  README.md → src/rendering/SceneManager.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Graphify Query CLI Commands** — claude_graphify_query, claude_graphify_path, claude_graphify_explain, claude_graphify_section [EXTRACTED 1.00]

## Communities (123 total, 12 thin omitted)

### Community 0 - "Graphify Knowledge Graph Rules"
Cohesion: 0.24
Nodes (10): graphify-out/graph.json, graphify-out/GRAPH_REPORT.md, Graphify Knowledge Graph Rules, graphify explain, graphify-out/, graphify path, graphify query, graphify section (+2 more)

### Community 1 - "Prompt per Antigravity — Gioco di F1 realistico (web app 3D)"
Cohesion: 0.13
Nodes (14): 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Scelte tecniche già decise, 4.1 Modalità di gioco, 4.2 Weekend di gara (carriera e multigiocatore), 4.3 Tempi e micro settori, 4.4 Vetture, piste e piloti, 4.5 Fisica realistica (+6 more)

### Community 2 - "package.json"
Cohesion: 0.11
Nodes (24): devDependencies, draco3dgltf@^1.5.9, @gltf-transform/core@^4.5.1, @gltf-transform/extensions@^4.5.1, @gltf-transform/functions@^4.5.1, sharp@^0.35.5, vite@^6.0.0, name (+16 more)

### Community 3 - "MenuManager"
Cohesion: 0.14
Nodes (5): exportCareerJson(), getRepresentativeDriverForTeam(), getTrackById(), hexToRgb(), MenuManager

### Community 4 - "CarModel3D.js"
Cohesion: 0.05
Nodes (58): extractConformalNumberGeometries(), FERRARI_NUMBER_MATERIALS, FERRARI_SPONSOR_MATERIALS, AI_DISTANT_HIDE_MATERIALS, AI_SKIP_BODY_MATERIALS, buildTemplateFromGltfScene(), calibrateCarPbrMaterial(), CAR_TEMPLATE_PROMISES (+50 more)

### Community 5 - "index.js"
Cohesion: 0.06
Nodes (24): ABU_DHABI_TRACK_DATA, AUSTIN_TRACK_DATA, AUSTRIA_TRACK_DATA, BAHRAIN_TRACK_DATA, BAKU_TRACK_DATA, BARCELONA_TRACK_DATA, HUNGARORING_TRACK_DATA, INTERLAGOS_TRACK_DATA (+16 more)

### Community 6 - "SceneManager.js"
Cohesion: 0.12
Nodes (21): three, AUTO_QUALITY_FALLBACK, DEFAULT_NIGHT_QUALITY, FLOODLIGHT_PARAMS, getLowerNightQuality(), getNightCircuitProfile(), getNightQualityConfig(), loadSavedNightQuality() (+13 more)

### Community 7 - "DriverModel3D.js"
Cohesion: 0.05
Nodes (67): 1. Mesh Organica Continua di Guanti + Polsini + Avambracci (`src/cars/DriverModel3D.js`), _animDeltaEuler, _animDeltaHandQuat, _animDeltaParentQuat, _animOffsetVec, buildDriverBundleFromGltfScene(), buildGlovesBundleFromGltfScene(), buildHelmetNeckConnector() (+59 more)

### Community 8 - "main.js"
Cohesion: 0.07
Nodes (33): formatAwardsSummary(), buildEntry(), createEmptyTrackRecord(), evaluateLapRecord(), evaluateSectorRecord(), getLapFieldForMode(), getTheoreticalBestLap(), getTrackRecord() (+25 more)

### Community 10 - "TrackBuilder.js"
Cohesion: 0.25
Nodes (17): addDistantHorizonHills(), buildBarrierGeometry(), buildBridgeDeckGeometry(), buildOpenPitRibbon(), buildOpenPitWallGeometry(), buildPitLaneMeshGroup(), buildRibbonFromSamples(), buildTrackMeshGroup() (+9 more)

### Community 11 - "ha"
Cohesion: 0.05
Nodes (75): ha(), Ae(), ag(), ah(), Be(), bg(), bh(), bi() (+67 more)

### Community 13 - "DynamicRacingLine"
Cohesion: 0.11
Nodes (16): sampleRacingLineAtArcDistance(), CAR_PHYSICS_CONFIG, WEATHER_CONFIG, buildCornerWeights(), buildSmoothedCurvature(), clamp(), computePlayerCurveCaps(), DEFAULT_DYNAMIC_RACING_LINE_MODE (+8 more)

### Community 14 - "Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica"
Cohesion: 0.08
Nodes (23): 10. Vincoli importanti, 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Modifica 1 — Pop up al centro dello schermo, 4. Modifica 2 — Animazioni fluide, 5. Modifica 3 — Finestra tempi / delta / nomi più lunga in verticale, 6.1 Linguaggio visivo da riprodurre, 6.2 Schermate di riferimento (adattale alle mie modalità e funzioni già esistenti) (+15 more)

### Community 15 - "CareerStorage.js"
Cohesion: 0.11
Nodes (40): CAREER_SCHEMA_VERSION, CAREER_STORAGE_KEY, clampByte(), clampCareerRoundIndex(), clampPos(), clampUnit(), computeLifetimeStatsFromCompletedCareers(), createDefaultCareerState() (+32 more)

### Community 17 - "draco_wasm_wrapper.js"
Cohesion: 0.06
Nodes (23): A(), B(), C(), D(), E(), G(), H(), I() (+15 more)

### Community 18 - "ma"
Cohesion: 0.12
Nodes (49): Ab(), ac(), Bb(), bc(), Bf(), Cb(), de(), ei() (+41 more)

### Community 19 - "Ka"
Cohesion: 0.20
Nodes (47): $a(), Aa(), Ad(), ai(), Bd(), $c(), Cd(), Cf() (+39 more)

### Community 20 - "keybindings.js"
Cohesion: 0.14
Nodes (14): ACTION_IDS, DEFAULT_KEYBINDINGS, FORBIDDEN_CODES, isBindableKeyCode(), KEYBIND_ACTIONS, KEYBINDINGS_STORAGE_KEY, loadKeybindings(), normalizeKeybindings() (+6 more)

### Community 21 - "draco_decoder.js"
Cohesion: 0.08
Nodes (24): AttributeOctahedronTransform(), AttributeQuantizationTransform(), AttributeTransformData(), castObject(), Decoder(), DecoderBuffer(), destroy(), DracoFloat32Array() (+16 more)

### Community 22 - "c"
Cohesion: 0.14
Nodes (35): Ba(), Ca(), cc(), Db(), Eb(), Eg(), Gc(), ic() (+27 more)

### Community 24 - "RoomManager"
Cohesion: 0.14
Nodes (7): peerjs@^1.5.5, peerjs, generateRoomCode(), getBrokerPeerId(), loadPeerClass(), normalizeRoomCode(), RoomManager

### Community 25 - "BotController.js"
Cohesion: 0.12
Nodes (23): BRAKE_CHECK_DISTANCES, _candLanes, clamp(), computeBotInput(), deterministicHash01(), findPitSampleAtS(), _nearbyDelta, _nearbyLat (+15 more)

### Community 26 - "fetch-cc0-assets.mjs"
Cohesion: 0.21
Nodes (15): AMBIENTCG_TEXTURES, findExistingFile(), inspectGlbJsonChunk(), inspectGltfMetadata(), POLYHAVEN_HDRIS, POLYHAVEN_MODELS, POLYHAVEN_TEXTURES, rebuildManifestAndCredits() (+7 more)

### Community 27 - "createWasm"
Cohesion: 0.16
Nodes (17): abort(), _abort(), addOnInit(), addRunDependency(), assert(), createWasm(), instantiateArrayBuffer(), instantiateAsync() (+9 more)

### Community 29 - "WorldState"
Cohesion: 0.10
Nodes (13): loadPhysicsSettings(), normalizePhysicsSettings(), physicsSettingsFromLegacyDifficulty(), cloneCarTiming(), cloneQualifyingState(), cloneSessionTiming(), WorldState, getQualifyingStageDuration() (+5 more)

### Community 30 - "GarageScene3D"
Cohesion: 0.12
Nodes (5): createDarkStudioFloorTexture(), createLowPolyWallMesh(), GarageScene3D, hash2D(), parseHexColor()

### Community 31 - "import-and-optimize-glbs.mjs"
Cohesion: 0.20
Nodes (10): ASSETS_ROOT, createOptimizerContext(), CRITICAL_FERRARI_MATERIALS, __dirname, __filename, FORCE, IMPORT_DIR, main() (+2 more)

### Community 32 - "Barrel_01"
Cohesion: 0.18
Nodes (11): draco, format, path, sizeBytes, track, draco, format, path (+3 more)

### Community 33 - "nature"
Cohesion: 0.05
Nodes (41): draco, format, path, sizeBytes, draco, format, path, sizeBytes (+33 more)

### Community 34 - "constants.js"
Cohesion: 0.14
Nodes (16): FIXED_DT, LOCAL_PLAYER_ID, MAX_ACCUMULATED_TIME, SIMULATION_TICK_RATE, SURFACE_PHYSICS, TIMING_CONFIG, TIRE_COMPOUND_IDS, TIRE_COMPOUNDS (+8 more)

### Community 35 - "PitLaneManager.js"
Cohesion: 0.11
Nodes (33): beginGarageAutoParking(), beginGarageExit(), beginRacePitStop(), clamp(), computePitStopVisualState(), createInitialPitLaneState(), evalCubicBezier(), evalCubicBezierDeriv() (+25 more)

### Community 36 - "normalizePhysicsSettings"
Cohesion: 0.20
Nodes (10): DEFAULT_DIFFICULTY_ID, DIFFICULTY_LEVELS, BOT_AI_MAX_LEVEL, BOT_AI_MIN_LEVEL, clamp(), DEFAULT_PHYSICS_SETTINGS, PHYSICS_SETTINGS_STORAGE_KEY, resolveEffectivePhysicsProfile() (+2 more)

### Community 37 - "LoadingScreenManager.js"
Cohesion: 0.16
Nodes (8): assetManager3D, BIOME_PRESETS, getTrackBiomeConfig(), NIGHT_URBAN_OVERRIDES, TRACK_BIOME_MAP, LoadingScreenManager, nextAnimationFrame(), sleepMs()

### Community 38 - "callRuntimeCallbacks"
Cohesion: 0.32
Nodes (8): addOnPostRun(), addOnPreRun(), callRuntimeCallbacks(), initRuntime(), postRun(), preRun(), run(), doRun()

### Community 39 - "PitGuideOverlay3D"
Cohesion: 0.24
Nodes (4): clamp(), createChevronTexture(), PitGuideOverlay3D, smoothstep01()

### Community 41 - "manifest.json"
Cohesion: 0.33
Nodes (5): dracoDecoderPath, garage, generatedAt, helmets, version

### Community 42 - "TrackProps3D.js"
Cohesion: 0.16
Nodes (23): isInsidePitFootprint(), BRAKING_BOARD_DISTANCES, BRAKING_BOARD_TEXTURE_CACHE, buildBrakingBoardsGroup(), buildGrandstandsGroup(), buildInstancedFromParts(), buildTrackProps3D(), circularArcDeltaForward() (+15 more)

### Community 43 - "verify-step5-drivers.mjs"
Cohesion: 0.19
Nodes (13): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, computeVisualSteeringWheelAngle() (+5 more)

### Community 44 - "trophies"
Cohesion: 0.18
Nodes (11): draco, format, path, sizeBytes, draco, format, path, sizeBytes (+3 more)

### Community 45 - "initGame"
Cohesion: 0.10
Nodes (3): InputManager, initGame(), formatCareerShortLabel()

### Community 46 - "queryTrackSurface"
Cohesion: 0.15
Nodes (21): COLLISION_CONFIG, applyWallBounce(), GARAGE_COLLISION_BYPASS_STATES, resolveCarToCarCollisions(), resolveTrackBarrierCollision(), updateCarLocalVelocityFromWorld(), quickReturnCarToPitEntry(), buildSplitTimes() (+13 more)

### Community 47 - "createF1CarMesh"
Cohesion: 0.25
Nodes (9): clamp(), computeVisualWheelSteerAngle(), createCockpitSteeringOverlay(), getCachedGlbSidewallMaterial(), getCachedGlbTreadMaterial(), getRecoloredSidewallTexture(), getTireTreadTexture(), getTireTreadTextureSet() (+1 more)

### Community 48 - "c"
Cohesion: 0.13
Nodes (24): c(), $b(), Cg(), Dd(), Df(), Dg(), gb(), Gh() (+16 more)

### Community 49 - "prompt-traiettorie.md"
Cohesion: 0.40
Nodes (4): 1. Base Dati: Estrazione e Mappatura delle Traiettorie Ideali Reali, 2. IA dei Bot: Traiettoria Ideale + Consapevolezza Spaziale + Personalità (Sempre Attiva), 3. Traiettoria Dinamica Visiva per il Giocatore (`DynamicRacingLine.js`) — Disattivabile nelle Impostazioni, Verifica Finale

### Community 50 - "hdri"
Cohesion: 0.15
Nodes (13): hdri, clear_day, cloudy_sunset, dry, heavy_rain, night, night_clear, overcast (+5 more)

### Community 51 - "4. Workflow Operativo (tutto in un colpo)"
Cohesion: 0.14
Nodes (13): 1. Ruolo & Obiettivo, 2. Problemi attuali da risolvere, 3. Vincoli & Regole Critiche (tassativi), 4. Workflow Operativo (tutto in un colpo), 5. Formato di Output, 6. Criteri di accettazione, A. Cupola celeste notturna procedurale (stelle, Luna, Via Lattea), B. Alone luminoso all'orizzonte (light pollution) (+5 more)

### Community 52 - "ModalManager"
Cohesion: 0.20
Nodes (4): isElement(), isHtmlBtn(), isHtmlEl(), ModalManager

### Community 53 - "textures"
Cohesion: 0.22
Nodes (9): diff, nor_gl, rough, diff, nor_gl, rough, textures, asphalt_pit_lane (+1 more)

### Community 55 - "PitLaneGeometry.js"
Cohesion: 0.26
Nodes (11): COMPACT_STREET_SPEC, DEFAULT_PIT_LANE_SPEC, getPitLaneConfig(), PIT_LANE_CONFIG_BY_TRACK, WIDE_PERMANENT_SPEC, buildPitLaneData(), clamp(), sampleTrackAtSignedOffset() (+3 more)

### Community 56 - "Importazione Modelli Sketchfab (Drop-in Automatico)"
Cohesion: 0.50
Nodes (3): Importazione Modelli Sketchfab (Drop-in Automatico), Monoposto F1 2026 (11 Scuderie), Piloti, Garage e Prop Opzionali

### Community 57 - "build_f1_trophies.py"
Cohesion: 0.13
Nodes (34): add_box(), add_cylinder(), build_dhl_fastest_lap_award(), build_fia_wcc_trophy(), build_fia_wdc_trophy(), build_gp_chalice(), build_gp_classic(), build_gp_materials() (+26 more)

### Community 58 - "ferrari"
Cohesion: 0.40
Nodes (5): ferrari, draco, path, sizeBytes, source

### Community 59 - "WeatherAndTireFx"
Cohesion: 0.17
Nodes (9): B. `PIANO SUB-STEP 2` (Realismo Visivo Monoposto, Particelle & Cieli HDRI — 100% Estetico), resolveLockedFrontWheels(), clamp(), createSoftPuffTexture(), mulberry32(), WEATHER_FX_CONFIG, WeatherAndTireFx, wrapPositive() (+1 more)

### Community 60 - "TrophyMuseumScene3D"
Cohesion: 0.14
Nodes (3): createMuseumStoneFloorTexture(), makeCanvasTexture(), TrophyMuseumScene3D

### Community 61 - "grass_004"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, grass_004

### Community 62 - "generate_f1_2026_tracks.mjs"
Cohesion: 0.31
Nodes (7): CALENDAR_2026_SPECS, convertGeoJsonToControlPoints(), __dirname, formatIndexModule(), formatTrackModule(), main(), OUT_DIR

### Community 63 - "aston_martin"
Cohesion: 0.40
Nodes (5): draco, path, sizeBytes, source, aston_martin

### Community 64 - "emscripten_realloc_buffer"
Cohesion: 0.50
Nodes (4): emscripten_realloc_buffer(), _emscripten_resize_heap(), getHeapMax(), updateMemoryViews()

### Community 65 - "intArrayFromString"
Cohesion: 0.50
Nodes (4): ensureString(), intArrayFromString(), lengthBytesUTF8(), stringToUTF8Array()

### Community 66 - "TrackFloodlights"
Cohesion: 0.23
Nodes (3): computeFloodlightTowers(), createLightPoolTexture(), TrackFloodlights

### Community 67 - "models"
Cohesion: 0.17
Nodes (12): draco, format, path, sizeBytes, Drill_01, steel_frame_shelves_01, models, garage (+4 more)

### Community 68 - "UiTheme.js"
Cohesion: 0.11
Nodes (20): getCareerConstructorStandings(), getCareerDriverStandings(), clampByte(), DEFAULT_KEY_HINTS, escapeAttr(), generateLowPolyBackgroundSvg(), generateTeamEmblemSvg(), generateTrackOutlineSvg() (+12 more)

### Community 69 - "CarPhysics.js"
Cohesion: 0.18
Nodes (28): ADVANCED_PHYSICS_CONFIG, getDifficultyConfig(), clamp(), createInitialAeroTireState(), fitFreshTires(), getTireCompoundSpec(), updateAeroAndTires(), clamp() (+20 more)

### Community 71 - "Proposed Changes (Step-by-Step)"
Cohesion: 0.14
Nodes (14): [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/SceneManager.js`, `src/rendering/GarageScene3D.js` & `src/ui/MenuManager.js`, [MODIFY] `src/rendering/GarageScene3D.js`, [MODIFY] `src/tracks/TrackBuilder.js`, `src/rendering/PitStopAnimator3D.js`, `scripts/import-and-optimize-glbs.mjs` & `public/assets/3d/manifest.json`, [NEW] `src/cars/CarLiveryAndNumbers.js`, [NEW] `src/cars/DriverModel3D.js` & [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/GarageScene3D.js`, `src/rendering/AssetManager3D.js`, [NEW] `src/tracks/TrackProps3D.js` & [MODIFY] `src/tracks/TrackBuilder.js`, Proposed Changes (Step-by-Step), Step 1 — Infrastruttura Asset 3D, Loader Draco/HDRI e Download Automatico CC0 *(COMPLETATO)* (+6 more)

### Community 72 - "fia_wdc"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fia_wdc

### Community 73 - "build-custom-asphalt-pbr.mjs"
Cohesion: 0.24
Nodes (9): clamp(), main(), mulberry32(), OUT_DIR, ROOT, sampleTransform(), SOURCE_PATH, synthesizeToroidalLayer() (+1 more)

### Community 74 - "Crediti e Licenze Asset 3D"
Cohesion: 0.29
Nodes (5): 1. Texture PBR 2K — Poly Haven & AmbientCG (CC0 Public Domain), 2. HDRI Sky & Environment Reflections — Poly Haven (CC0 Public Domain), 3. Modelli 3D Natura, Pista & Officina — Poly Haven (CC0 Public Domain), 4. Monoposto, Piloti e Garage F1 — Sketchfab (CC-BY / CC-BY-NC-SA), Crediti e Licenze Asset 3D

### Community 75 - "Richiesta Pianificazione — PIANO PRE STEP 4"
Cohesion: 0.22
Nodes (8): 1. Pit Lane, Box Scuderie e Aggiornamento Piano 3D, 2. Interfaccia (HUD), Minimappe e Transizioni, 3. Nuovo Flusso Qualifiche (Q1 → Q2 → Q3 → Griglia di Gara), 4. Miglioramento Bot e Valutazione IA, 5. Fisica: Degrado Gomme, Pit Stop e Sezione Impostazioni "FISICA", 6. Modalità Carriera Predefinita (Calendario Fisso + 3 Preset), Deliverable Richiesti, Richiesta Pianificazione — PIANO PRE STEP 4

### Community 76 - "QualifyingManager.js"
Cohesion: 0.17
Nodes (19): TRACK_RECOVERY_BYPASS_PIT_STATES, buildQualifyingStandings(), canSkipQualifying(), computeSimulatedQualifyingLap(), createInitialQualifyingState(), finalizeQualifyingStage(), hashDriverStage(), isCarParkedInBox() (+11 more)

### Community 77 - "main"
Cohesion: 0.22
Nodes (15): ASSETS_ROOT, __dirname, downloadAmbientCgTexture(), downloadPolyHavenHdri(), downloadPolyHavenModel(), downloadPolyHavenTexture(), downloadToFile(), fetchWithRetry() (+7 more)

### Community 78 - "CarLiveryAndNumbers.js"
Cohesion: 0.24
Nodes (20): createDriverNumberDecalsAssembly(), FERRARI_ATLAS_TEX_CACHE, getCachedDriverDecalMaterial(), getDriverNumberDecalTexture(), getFerrariNumbersAtlasTexture(), getRelativeLuminance(), getSharedFallbackDecalGeometries(), getTeamLiveryProfile() (+12 more)

### Community 79 - "prompt-modifiche-finali.md"
Cohesion: 0.33
Nodes (5): 1. Calibrazione Colori Realistica, HDR & Bloom Selettivo (`SceneManager.js` / `SkyPresets.js` / `TrackBuilder.js`), 2. Nitidezza Pista da Lontano e Eliminazione Aliasing/Sfocatura (`TrackBuilder.js` / `AssetManager3D.js` / `SceneManager.js`), 3. Rimozione Corpo Pilota e Caschi Personalizzati + Mani Realistiche sul Volante (`DriverModel3D.js` / `CarModel3D.js` / `GarageScene3D.js` / `manifest.json`), 4. Cartelli Distanza Frenata a Bordo Pista (`200m`, `150m`, `100m`, `50m`) (`TrackProps3D.js` / `TrackBuilder.js`), Verifica Finale

### Community 80 - "TrophyMuseumScene3D.js"
Cohesion: 0.30
Nodes (11): countCareerAwards(), ALL_TROPHY_IDS, drawGpSlotPlaque(), drawPedestalPlaque(), drawRoundedRect(), drawWallBannerTexture(), fitText(), formatCareerWinHeadline() (+3 more)

### Community 81 - "driver_f1"
Cohesion: 0.18
Nodes (11): draco, path, sizeBytes, source, drivers, driver_f1, f1_racing_gloves, draco (+3 more)

### Community 82 - "Catalogo Verificato degli Asset 3D Trovati"
Cohesion: 0.29
Nodes (7): A. Monoposto delle 11 Scuderie F1 2026, B. Corpi dei Piloti 3D (Seduti in Abitacolo) & Caschi Reali Sketchfab, C. Alberi, Erba e Natura Circostante (100% Download Automatico CC0), Catalogo Verificato degli Asset 3D Trovati, D. Pista Realistica & Strutture Bordo Pista (Download Automatico CC0), E. Garage F1 3D (`GARAGE & UPGRADE`), F. Pit Lane 3D, Box delle 11 Scuderie & Meccanici Pit Stop (Tutte le 24 Piste — Integrato con `PIANO PRE STEP 4`)

### Community 84 - "security_camera_01"
Cohesion: 0.40
Nodes (5): security_camera_01, draco, format, path, sizeBytes

### Community 85 - "prompt-correzione-mani.md"
Cohesion: 0.50
Nodes (3): 2. Vera Cinematica Inversa (IK) Avambracci in Sterzata & Micro-Vibrazioni (`DriverModel3D.js` / `CarModel3D.js`), 3. Animazioni Naturali Dita su Pulsanti & Palette (Compatibili con gli Hook Esistenti), 4. Verifica Finale & Controllo Visivo

### Community 86 - "cars"
Cohesion: 0.33
Nodes (6): draco, path, sizeBytes, source, cars, alpine

### Community 87 - "verify-step4-cars.mjs"
Cohesion: 0.23
Nodes (11): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, TEAM_LIVERY_PROFILES (+3 more)

### Community 88 - "GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)"
Cohesion: 0.17
Nodes (12): 1. Stack Tecnico & Comandi Rapidi, 2. Architettura a Layer, 3. Struttura Completa del Progetto, 4. Contenuti & Gameplay, 5. Stato Attuale dei Lavori (Roadmap), 6. Regole d'Oro & Vincoli per Claude / Agenti, A. `PIANO A` *(ex `PIANO GRAFICA 3D`)* — Upgrade Asset 3D Ad Alta Risoluzione (dettaglio completo in [docs/PIANO_A.md](docs/PIANO_A.md)), C. `PIANO PRE STEP 4` (Pit Lane, Qualifiche dai Box, Bot Avanzati, Fisica Modulare & Carriera Fissa) (+4 more)

### Community 89 - "palm_tree"
Cohesion: 0.33
Nodes (6): optional, palm_tree, draco, format, path, sizeBytes

### Community 90 - "cadillac"
Cohesion: 0.40
Nodes (5): draco, path, sizeBytes, source, cadillac

### Community 91 - "fetch-real-racelines.mjs"
Cohesion: 0.13
Nodes (35): alignClosedLoopToTarget(), BUNDLE_OUT_FILE, clamp(), __dirname, encodeFloatToInt16B64(), extractFromOpenF1(), extractFromTumftm(), fetchOpenF1SessionsPool() (+27 more)

### Community 92 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, assets:fetch-cc0, assets:import, build, dev, fetch-racelines, preview

### Community 94 - "metal_tool_chest"
Cohesion: 0.40
Nodes (5): metal_tool_chest, draco, format, path, sizeBytes

### Community 95 - "PitLaneMapHud"
Cohesion: 0.27
Nodes (4): clamp(), PIT_MAP_ACTIVE_STATES, PitLaneMapHud, TEAM_SHORT_TAGS

### Community 96 - "PIANO A — Upgrade Asset 3D Ad Alta Risoluzione (Monoposto 2026, Piloti, Natura, Piste PBR, Garage 3D & Pit Lane/Box 24 Piste)"
Cohesion: 0.29
Nodes (7): Architettura della Pipeline Asset 3D, Automated Tests, Goal Description, Manual Verification, PIANO A — Upgrade Asset 3D Ad Alta Risoluzione (Monoposto 2026, Piloti, Natura, Piste PBR, Garage 3D & Pit Lane/Box 24 Piste), User Review Required, Verification Plan

### Community 97 - "GraphicsDebugPane.js"
Cohesion: 0.20
Nodes (9): dependencies, postprocessing@^6.39.6, three@^0.170.0, tweakpane@^4.0.5, postprocessing, tweakpane, initGraphicsDebugPane(), TONE_MAPPING_OPTIONS (+1 more)

### Community 98 - "MenuManager.js"
Cohesion: 0.07
Nodes (35): CAMERA_MODES, CAREER_RACE_LAPS, RACE_TOTAL_LAPS, PHYSICS_TOGGLE_DEFS, CAMERA_FEEL_CONFIG, CAMERA_STORAGE_KEY, DEFAULT_CAMERA_MODE_ID, loadDefaultCameraMode() (+27 more)

### Community 99 - "mountRiggedGloveFromTemplate"
Cohesion: 0.22
Nodes (8): 1. Correzione Cinematica IK, Postura F1 e Sterzata (`DriverModel3D.js` / `CarModel3D.js`), 2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`), 3. Materiale Nomex Opaco sul Percorso GLB/Studio (`DriverModel3D.js`), 4. Micro-vibrazioni Dinamiche (Solo Verifica, Non Alterare), Verifica Finale, applyBoneHandDelta(), applyStaticClosedGripPose(), mountRiggedGloveFromTemplate()

### Community 100 - "PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*"
Cohesion: 0.29
Nodes (5): Decisioni Confermate, Flusso Stati Carriera (`v3`), Obiettivo, PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*, Stato Avanzamento Step

### Community 101 - "prompt-modifiche-random.md"
Cohesion: 0.29
Nodes (6): 1. Rimozione Sistema Soldi, Upgrade e Pulizia UI, 2. Gestione Carriera (Avvio, Blocco Scuderia, Reset e Storico), 3. Sezione Trofei e Premi Reali (Qualifiche + Gare), 4. Schermata Selezione Team (`TEAM SELECT`), 5. Schermata Selezione Pista (`TRACK SELECT`), Deliverable Richiesti (Step 0)

### Community 102 - "gravelly_sand"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, gravelly_sand

### Community 103 - "audi"
Cohesion: 0.40
Nodes (5): draco, path, sizeBytes, source, audi

### Community 104 - "gp_chalice"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_chalice

### Community 105 - "haas"
Cohesion: 0.40
Nodes (5): haas, draco, path, sizeBytes, source

### Community 106 - "mclaren"
Cohesion: 0.40
Nodes (5): mclaren, draco, path, sizeBytes, source

### Community 107 - "mercedes"
Cohesion: 0.40
Nodes (5): mercedes, draco, path, sizeBytes, source

### Community 108 - "racing_bulls"
Cohesion: 0.40
Nodes (5): racing_bulls, draco, path, sizeBytes, source

### Community 109 - "red_bull"
Cohesion: 0.40
Nodes (5): red_bull, draco, path, sizeBytes, source

### Community 110 - "williams"
Cohesion: 0.40
Nodes (5): williams, draco, path, sizeBytes, source

### Community 111 - "power_box_01"
Cohesion: 0.40
Nodes (5): power_box_01, draco, format, path, sizeBytes

### Community 112 - "gp_classic"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_classic

### Community 113 - "gp_modern"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_modern

### Community 114 - "street_lamp_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, street_lamp_01

### Community 115 - "concrete_wall_007"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, concrete_wall_007

### Community 116 - "gp_monaco"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_monaco

### Community 117 - "pirelli_pole"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, pirelli_pole

### Community 119 - "coast_sand_01"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, coast_sand_01

### Community 120 - "concrete_floor_painted"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, concrete_floor_painted

### Community 121 - "metal_plate"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, metal_plate

## Knowledge Gaps
- **5 isolated node(s):** `graphify explain`, `graphify path`, `graphify section`, `graphify-out/GRAPH_REPORT.md`, `graphify-out/wiki/index.md`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 620 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Cartella `src/`` connect `draco_wasm_wrapper.js` to `MenuManager`, `main.js`, `QualifyingManager.js`, `initGame`, `queryTrackSurface`, `SceneManager`, `GameLoop`, `AssetManager3D`, `GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)`, `RoomManager`, `WeatherAndTireFx`, `WorldState`?**
  _High betweenness centrality (0.291) - this node is a cross-community bridge._
- **Are the 178 inferred relationships involving `ha()` (e.g. with `ac()` and `Ad()`) actually correct?**
  _`ha()` has 178 INFERRED edges - model-reasoned connections that need verification._
- **What connects `graphify explain`, `graphify path`, `graphify section` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Prompt per Antigravity — Gioco di F1 realistico (web app 3D)` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `Yh()` connect `ma` to `Ka`, `draco_wasm_wrapper.js`, `ha`?**
  _High betweenness centrality (0.133) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ja()` (e.g. with `ha()` and `e()`) actually correct?**
  _`ja()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.1076923076923077 - nodes in this community are weakly interconnected._