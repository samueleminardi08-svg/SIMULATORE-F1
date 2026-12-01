# Graph Report - GIOCO F1  (2026-12-01)

## Corpus Check
- 140 files · ~238,503 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 52 file(s) not represented in the graph (top: .glb 37, .hdr 11, (none) 2)
- WARNING: 52 of 232 files seen (22%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 2064 nodes · 5544 edges · 114 communities (102 shown, 12 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 608 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7419d406`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Graphify Knowledge Graph Rules
- Prompt per Antigravity — Gioco di F1 realistico (web app 3D)
- package.json
- MenuManager
- CarModel3D.js
- index.js
- DynamicRacingLine.js
- SceneManager.js
- main.js
- test_track.js
- TrackBuilder.js
- ha
- MenuManager.js
- Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica
- CareerStorage.js
- draco_wasm_wrapper.js
- ma
- Ka
- constants.js
- draco_decoder.js
- Ka
- AssetManager3D
- RoomManager
- BotController.js
- fetch-cc0-assets.mjs
- createWasm
- ExceptionInfo
- asset-catalog.mjs
- GarageScene3D
- import-and-optimize-glbs.mjs
- Barrel_01
- nature
- createF1CarMesh
- PitLaneManager.js
- GraphicsDebugPane.js
- LoadingScreenManager.js
- callRuntimeCallbacks
- .constructor
- CameraController
- manifest.json
- TrackProps3D.js
- NightLightingConfig.js
- trophies
- initGame
- queryTrackSurface
- WorldState
- c
- prompt-traiettorie.md
- hdri
- buildTemplateFromGltfScene
- ModalManager
- asphalt_pit_lane
- gravelly_sand
- TrackSurface.js
- Importazione Modelli Sketchfab (Drop-in Automatico)
- build_f1_trophies.py
- textures
- WeatherAndTireFx
- TrophyMuseumScene3D
- grass_004
- generate_f1_2026_tracks.mjs
- ferrari
- emscripten_realloc_buffer
- intArrayFromString
- .startSession
- models
- UiTheme.js
- PitLaneMapHud
- Proposed Changes (Step-by-Step)
- DynamicRacingLine.js
- build-custom-asphalt-pbr.mjs
- SceneManager
- Richiesta Pianificazione — PIANO PRE STEP 4
- QualifyingManager.js
- TrackRecordsStorage.js
- CarLiveryAndNumbers.js
- ._syncHomeScreen
- 4. Workflow Operativo (tutto in un colpo)
- concrete_wall_007
- metal_plate
- security_camera_01
- .applySnapshot
- cars
- verify-step4-cars.mjs
- GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)
- palm_tree
- loadDynamicRacingLineMode
- main.js
- scripts
- normalizePhysicsSettings
- AeroAndTires.js
- aston_martin
- NightSky
- Crediti e Licenze Asset 3D
- Catalogo Verificato degli Asset 3D Trovati
- PIANO A — Upgrade Asset 3D Ad Alta Risoluzione (Monoposto 2026, Piloti, Natura, Piste PBR, Garage 3D & Pit Lane/Box 24 Piste)
- PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*
- prompt-modifiche-random.md
- audi
- cadillac
- haas
- mclaren
- mercedes
- racing_bulls
- red_bull
- williams
- metal_tool_chest
- steel_frame_shelves_01
- VirtualInputFilter.js

## God Nodes (most connected - your core abstractions)
1. `ha()` - 234 edges
2. `ja()` - 144 edges
3. `initGame()` - 109 edges
4. `Ka()` - 94 edges
5. `v()` - 79 edges
6. `Na()` - 61 edges
7. `SceneManager` - 56 edges
8. `MenuManager` - 56 edges
9. `HudOverlay` - 52 edges
10. `c()` - 50 edges

## Surprising Connections (you probably didn't know these)
- `[NEW] `src/tracks/TrackProps3D.js` & [MODIFY] `src/tracks/TrackBuilder.js`` --references--> `queryTrackSurface()`  [INFERRED]
  docs/PIANO_A.md → src/tracks/TrackSurface.js
- `6. Regole d'Oro & Vincoli per Claude / Agenti` --references--> `AssetManager3D`  [INFERRED]
  README.md → src/rendering/AssetManager3D.js
- `Cartella `src/`` --references--> `HudOverlay`  [INFERRED]
  README.md → src/ui/HudOverlay.js
- `Cartella `src/`` --references--> `SceneManager`  [INFERRED]
  README.md → src/rendering/SceneManager.js
- `3. Vincoli & Regole Critiche (tassativi)` --references--> `WorldState`  [INFERRED]
  PROMPT/prompt-F1-cielo-notturno-realistico.md → src/core/WorldState.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Graphify Query CLI Commands** — claude_graphify_query, claude_graphify_path, claude_graphify_explain, claude_graphify_section [EXTRACTED 1.00]

## Communities (114 total, 12 thin omitted)

### Community 0 - "Graphify Knowledge Graph Rules"
Cohesion: 0.24
Nodes (10): graphify-out/graph.json, graphify-out/GRAPH_REPORT.md, Graphify Knowledge Graph Rules, graphify explain, graphify-out/, graphify path, graphify query, graphify section (+2 more)

### Community 1 - "Prompt per Antigravity — Gioco di F1 realistico (web app 3D)"
Cohesion: 0.13
Nodes (14): 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Scelte tecniche già decise, 4.1 Modalità di gioco, 4.2 Weekend di gara (carriera e multigiocatore), 4.3 Tempi e micro settori, 4.4 Vetture, piste e piloti, 4.5 Fisica realistica (+6 more)

### Community 2 - "package.json"
Cohesion: 0.11
Nodes (23): devDependencies, draco3dgltf@^1.5.9, @gltf-transform/core@^4.5.1, @gltf-transform/extensions@^4.5.1, @gltf-transform/functions@^4.5.1, sharp@^0.35.5, vite@^6.0.0, name (+15 more)

### Community 4 - "CarModel3D.js"
Cohesion: 0.06
Nodes (33): AI_DISTANT_HIDE_MATERIALS, AI_SKIP_BODY_MATERIALS, CAR_TEMPLATE_PROMISES, CAR_TEMPLATE_REGISTRY, CAR_VISUAL_CONFIG, FALLBACK_UPGRADE_LISTENERS, GLB_SCALE_X, GLB_SCALE_YZ (+25 more)

### Community 5 - "index.js"
Cohesion: 0.06
Nodes (25): ABU_DHABI_TRACK_DATA, AUSTIN_TRACK_DATA, AUSTRIA_TRACK_DATA, BAHRAIN_TRACK_DATA, BAKU_TRACK_DATA, BARCELONA_TRACK_DATA, HUNGARORING_TRACK_DATA, DEFAULT_TRACK_ID (+17 more)

### Community 6 - "DynamicRacingLine.js"
Cohesion: 0.16
Nodes (7): buildCornerWeights(), buildSmoothedCurvature(), clamp(), computePlayerCurveCaps(), DynamicRacingLine, samplePeriodicArray(), smoothstep()

### Community 7 - "SceneManager.js"
Cohesion: 0.10
Nodes (22): three@^0.170.0, three, CORNER_DEFS, createMechanicMesh(), createPitStopRig(), createSpareWheelMesh(), PitStopAnimator3D, DAY_TRACK_RANDOM_POOL (+14 more)

### Community 8 - "main.js"
Cohesion: 0.10
Nodes (12): formatAwardsSummary(), formatDeltaTime(), formatLapTime(), formatSectorTime(), extractDriverSurname(), formatTimerMMSS(), getDeltaColorClass(), getLogoClassName() (+4 more)

### Community 10 - "TrackBuilder.js"
Cohesion: 0.16
Nodes (20): isInsidePitFootprint(), BIOME_PRESETS, NIGHT_URBAN_OVERRIDES, TRACK_BIOME_MAP, addDistantHorizonHills(), buildBarrierGeometry(), buildBridgeDeckGeometry(), buildOpenPitRibbon() (+12 more)

### Community 11 - "ha"
Cohesion: 0.05
Nodes (75): ha(), Ae(), ag(), ah(), Be(), bg(), bh(), bi() (+67 more)

### Community 13 - "MenuManager.js"
Cohesion: 0.11
Nodes (25): ACTION_IDS, DEFAULT_KEYBINDINGS, FORBIDDEN_CODES, formatKeyCodeLabel(), isBindableKeyCode(), KEYBIND_ACTIONS, KEYBINDINGS_STORAGE_KEY, loadKeybindings() (+17 more)

### Community 14 - "Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica"
Cohesion: 0.08
Nodes (23): 10. Vincoli importanti, 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Modifica 1 — Pop up al centro dello schermo, 4. Modifica 2 — Animazioni fluide, 5. Modifica 3 — Finestra tempi / delta / nomi più lunga in verticale, 6.1 Linguaggio visivo da riprodurre, 6.2 Schermate di riferimento (adattale alle mie modalità e funzioni già esistenti) (+15 more)

### Community 15 - "CareerStorage.js"
Cohesion: 0.11
Nodes (43): CAREER_SCHEMA_VERSION, CAREER_STORAGE_KEY, clampByte(), clampCareerRoundIndex(), clampPos(), clampUnit(), computeLifetimeStatsFromCompletedCareers(), createDefaultCareerState() (+35 more)

### Community 17 - "draco_wasm_wrapper.js"
Cohesion: 0.06
Nodes (23): A(), B(), C(), D(), E(), G(), H(), I() (+15 more)

### Community 18 - "ma"
Cohesion: 0.12
Nodes (49): Ab(), ac(), Bb(), bc(), Bf(), Cb(), de(), ei() (+41 more)

### Community 19 - "Ka"
Cohesion: 0.20
Nodes (47): $a(), Aa(), Ad(), ai(), Bd(), $c(), Cd(), Cf() (+39 more)

### Community 20 - "constants.js"
Cohesion: 0.21
Nodes (24): ADVANCED_PHYSICS_CONFIG, getDifficultyConfig(), clamp(), createInitialCarState(), evalCubicBezier(), evalCubicBezierDeriv(), handleAutoPitBoxControl(), lerpAngleRad() (+16 more)

### Community 21 - "draco_decoder.js"
Cohesion: 0.08
Nodes (24): AttributeOctahedronTransform(), AttributeQuantizationTransform(), AttributeTransformData(), castObject(), Decoder(), DecoderBuffer(), destroy(), DracoFloat32Array() (+16 more)

### Community 22 - "Ka"
Cohesion: 0.14
Nodes (35): Ba(), Ca(), cc(), Db(), Eb(), Eg(), Gc(), ic() (+27 more)

### Community 24 - "RoomManager"
Cohesion: 0.16
Nodes (5): generateRoomCode(), getBrokerPeerId(), loadPeerClass(), normalizeRoomCode(), RoomManager

### Community 25 - "BotController.js"
Cohesion: 0.11
Nodes (25): BRAKE_CHECK_DISTANCES, _candLanes, clamp(), computeBotInput(), deterministicHash01(), findPitSampleAtS(), _nearbyDelta, _nearbyLat (+17 more)

### Community 26 - "fetch-cc0-assets.mjs"
Cohesion: 0.21
Nodes (16): ASSETS_ROOT, createGltfNodeIO(), __dirname, downloadAmbientCgTexture(), downloadPolyHavenHdri(), downloadPolyHavenModel(), downloadPolyHavenTexture(), downloadToFile() (+8 more)

### Community 27 - "createWasm"
Cohesion: 0.16
Nodes (17): abort(), _abort(), addOnInit(), addRunDependency(), assert(), createWasm(), instantiateArrayBuffer(), instantiateAsync() (+9 more)

### Community 29 - "asset-catalog.mjs"
Cohesion: 0.23
Nodes (14): AMBIENTCG_TEXTURES, findExistingFile(), inspectGlbJsonChunk(), inspectGltfMetadata(), POLYHAVEN_HDRIS, POLYHAVEN_MODELS, POLYHAVEN_TEXTURES, rebuildManifestAndCredits() (+6 more)

### Community 30 - "GarageScene3D"
Cohesion: 0.13
Nodes (5): createDarkStudioFloorTexture(), createLowPolyWallMesh(), GarageScene3D, hash2D(), parseHexColor()

### Community 31 - "import-and-optimize-glbs.mjs"
Cohesion: 0.18
Nodes (11): SKETCHFAB_BY_FILENAME, ASSETS_ROOT, createOptimizerContext(), CRITICAL_FERRARI_MATERIALS, __dirname, __filename, FORCE, IMPORT_DIR (+3 more)

### Community 32 - "Barrel_01"
Cohesion: 0.12
Nodes (16): draco, format, path, sizeBytes, track, draco, format, path (+8 more)

### Community 33 - "nature"
Cohesion: 0.05
Nodes (41): draco, format, path, sizeBytes, draco, format, path, sizeBytes (+33 more)

### Community 34 - "createF1CarMesh"
Cohesion: 0.16
Nodes (17): buildGlbDriverGroup(), clamp(), computeVisualWheelSteerAngle(), createCockpitSteeringOverlay(), createF1CarMesh(), createHelmetShellGeometry(), createWheelAssembly(), getCachedGlbSidewallMaterial() (+9 more)

### Community 35 - "PitLaneManager.js"
Cohesion: 0.11
Nodes (33): beginGarageAutoParking(), beginGarageExit(), beginRacePitStop(), clamp(), computePitStopVisualState(), createInitialPitLaneState(), evalCubicBezier(), evalCubicBezierDeriv() (+25 more)

### Community 36 - "GraphicsDebugPane.js"
Cohesion: 0.18
Nodes (10): dependencies, peerjs@^1.5.5, postprocessing@^6.39.6, tweakpane@^4.0.5, peerjs, postprocessing, tweakpane, initGraphicsDebugPane() (+2 more)

### Community 37 - "LoadingScreenManager.js"
Cohesion: 0.23
Nodes (4): assetManager3D, LoadingScreenManager, nextAnimationFrame(), sleepMs()

### Community 38 - "callRuntimeCallbacks"
Cohesion: 0.32
Nodes (8): addOnPostRun(), addOnPreRun(), callRuntimeCallbacks(), initRuntime(), postRun(), preRun(), run(), doRun()

### Community 39 - ".constructor"
Cohesion: 0.11
Nodes (5): DaySkyDome, clamp(), createChevronTexture(), PitGuideOverlay3D, smoothstep01()

### Community 40 - "CameraController"
Cohesion: 0.16
Nodes (10): CAMERA_MODES, CAMERA_FEEL_CONFIG, CAMERA_STORAGE_KEY, CameraController, clamp(), DEFAULT_CAMERA_MODE_ID, loadDefaultCameraMode(), MAX_ONBOARD_HORIZON_PITCH_RAD (+2 more)

### Community 41 - "manifest.json"
Cohesion: 0.33
Nodes (5): dracoDecoderPath, drivers, garage, generatedAt, version

### Community 42 - "TrackProps3D.js"
Cohesion: 0.26
Nodes (14): buildGrandstandsGroup(), buildInstancedFromParts(), buildTrackProps3D(), computeTrackPropsLayout(), createGrandstandRoofBannerTexture(), createStartBannerTexture(), extractNormalizedParts(), hashString() (+6 more)

### Community 43 - "NightLightingConfig.js"
Cohesion: 0.10
Nodes (16): AUTO_QUALITY_FALLBACK, DEFAULT_NIGHT_QUALITY, FLOODLIGHT_PARAMS, getLowerNightQuality(), getNightCircuitProfile(), getNightQualityConfig(), NIGHT_CIRCUIT_PROFILES, NIGHT_QUALITY_LEVELS (+8 more)

### Community 44 - "trophies"
Cohesion: 0.05
Nodes (41): draco, format, path, sizeBytes, draco, format, path, sizeBytes (+33 more)

### Community 45 - "initGame"
Cohesion: 0.16
Nodes (3): GameLoop, InputManager, initGame()

### Community 46 - "queryTrackSurface"
Cohesion: 0.19
Nodes (19): TIMING_CONFIG, getCarTrackRecoveryState(), TRACK_RECOVERY_BYPASS_PIT_STATES, quickReturnCarToPitEntry(), computeStartingGridTransforms(), GRID_WAIT_AFTER_QUALI_SECONDS, buildSplitTimes(), clamp() (+11 more)

### Community 48 - "c"
Cohesion: 0.13
Nodes (24): c(), $b(), Cg(), Dd(), Df(), Dg(), gb(), Gh() (+16 more)

### Community 49 - "prompt-traiettorie.md"
Cohesion: 0.40
Nodes (4): 1. Base Dati: Estrazione e Mappatura delle Traiettorie Ideali Reali, 2. IA dei Bot: Traiettoria Ideale + Consapevolezza Spaziale + Personalità (Sempre Attiva), 3. Traiettoria Dinamica Visiva per il Giocatore (`DynamicRacingLine.js`) — Disattivabile nelle Impostazioni, Verifica Finale

### Community 50 - "hdri"
Cohesion: 0.15
Nodes (13): hdri, clear_day, cloudy_sunset, dry, heavy_rain, night, night_clear, overcast (+5 more)

### Community 51 - "buildTemplateFromGltfScene"
Cohesion: 0.17
Nodes (17): extractConformalNumberGeometries(), buildTemplateFromGltfScene(), calibrateCarPbrMaterial(), computeNormalizationMatrix(), computeWheelAxleVector(), extractNativeCarNumber(), isIgnoredExtraMesh(), isNumbersMaterialRole() (+9 more)

### Community 52 - "ModalManager"
Cohesion: 0.20
Nodes (4): isElement(), isHtmlBtn(), isHtmlEl(), ModalManager

### Community 53 - "asphalt_pit_lane"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, asphalt_pit_lane

### Community 54 - "gravelly_sand"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, gravelly_sand

### Community 55 - "TrackSurface.js"
Cohesion: 0.13
Nodes (24): COLLISION_CONFIG, applyWallBounce(), GARAGE_COLLISION_BYPASS_STATES, resolveCarToCarCollisions(), resolveTrackBarrierCollision(), updateCarLocalVelocityFromWorld(), COMPACT_STREET_SPEC, DEFAULT_PIT_LANE_SPEC (+16 more)

### Community 56 - "Importazione Modelli Sketchfab (Drop-in Automatico)"
Cohesion: 0.50
Nodes (3): Importazione Modelli Sketchfab (Drop-in Automatico), Monoposto F1 2026 (11 Scuderie), Piloti, Garage e Prop Opzionali

### Community 57 - "build_f1_trophies.py"
Cohesion: 0.13
Nodes (34): add_box(), add_cylinder(), build_dhl_fastest_lap_award(), build_fia_wcc_trophy(), build_fia_wdc_trophy(), build_gp_chalice(), build_gp_classic(), build_gp_materials() (+26 more)

### Community 58 - "textures"
Cohesion: 0.15
Nodes (13): diff, nor_gl, rough, diff, nor_gl, rough, diff, nor_gl (+5 more)

### Community 59 - "WeatherAndTireFx"
Cohesion: 0.17
Nodes (9): B. `PIANO SUB-STEP 2` (Realismo Visivo Monoposto, Particelle & Cieli HDRI — 100% Estetico), resolveLockedFrontWheels(), clamp(), createSoftPuffTexture(), mulberry32(), WEATHER_FX_CONFIG, WeatherAndTireFx, wrapPositive() (+1 more)

### Community 60 - "TrophyMuseumScene3D"
Cohesion: 0.07
Nodes (14): ALL_TROPHY_IDS, createMuseumStoneFloorTexture(), drawGpSlotPlaque(), drawPedestalPlaque(), drawRoundedRect(), drawWallBannerTexture(), fitText(), formatCareerShortLabel() (+6 more)

### Community 61 - "grass_004"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, grass_004

### Community 62 - "generate_f1_2026_tracks.mjs"
Cohesion: 0.27
Nodes (7): CALENDAR_2026_SPECS, convertGeoJsonToControlPoints(), __dirname, formatIndexModule(), formatTrackModule(), main(), OUT_DIR

### Community 63 - "ferrari"
Cohesion: 0.40
Nodes (5): ferrari, draco, path, sizeBytes, source

### Community 64 - "emscripten_realloc_buffer"
Cohesion: 0.50
Nodes (4): emscripten_realloc_buffer(), _emscripten_resize_heap(), getHeapMax(), updateMemoryViews()

### Community 65 - "intArrayFromString"
Cohesion: 0.50
Nodes (4): ensureString(), intArrayFromString(), lengthBytesUTF8(), stringToUTF8Array()

### Community 66 - ".startSession"
Cohesion: 0.24
Nodes (5): createInitialRaceState(), getEffectiveTotalProgress(), updateRaceState(), createSessionTimingState(), resolveSkyPreset()

### Community 67 - "models"
Cohesion: 0.17
Nodes (12): draco, format, path, sizeBytes, Drill_01, power_box_01, models, garage (+4 more)

### Community 68 - "UiTheme.js"
Cohesion: 0.19
Nodes (14): clampByte(), DEFAULT_KEY_HINTS, generateLowPolyBackgroundSvg(), hash2D(), mixRgb(), parseHexRgb(), renderKeyHints(), resolveHintRole() (+6 more)

### Community 71 - "Proposed Changes (Step-by-Step)"
Cohesion: 0.14
Nodes (14): [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/SceneManager.js`, `src/rendering/GarageScene3D.js` & `src/ui/MenuManager.js`, [MODIFY] `src/rendering/GarageScene3D.js`, [MODIFY] `src/tracks/TrackBuilder.js`, `src/rendering/PitStopAnimator3D.js`, `scripts/import-and-optimize-glbs.mjs` & `public/assets/3d/manifest.json`, [NEW] `src/cars/CarLiveryAndNumbers.js`, [NEW] `src/cars/DriverModel3D.js` & [MODIFY] `src/cars/CarModel3D.js`, [NEW] `src/tracks/TrackProps3D.js` & [MODIFY] `src/tracks/TrackBuilder.js`, Proposed Changes (Step-by-Step), Step 1 — Infrastruttura Asset 3D, Loader Draco/HDRI e Download Automatico CC0 *(COMPLETATO)* (+6 more)

### Community 72 - "DynamicRacingLine.js"
Cohesion: 0.14
Nodes (31): alignClosedLoopToTarget(), BUNDLE_OUT_FILE, clamp(), __dirname, encodeFloatToInt16B64(), extractFromOpenF1(), extractFromTumftm(), fetchOpenF1SessionsPool() (+23 more)

### Community 73 - "build-custom-asphalt-pbr.mjs"
Cohesion: 0.27
Nodes (9): clamp(), main(), mulberry32(), OUT_DIR, ROOT, sampleTransform(), SOURCE_PATH, synthesizeToroidalLayer() (+1 more)

### Community 75 - "Richiesta Pianificazione — PIANO PRE STEP 4"
Cohesion: 0.22
Nodes (8): 1. Pit Lane, Box Scuderie e Aggiornamento Piano 3D, 2. Interfaccia (HUD), Minimappe e Transizioni, 3. Nuovo Flusso Qualifiche (Q1 → Q2 → Q3 → Griglia di Gara), 4. Miglioramento Bot e Valutazione IA, 5. Fisica: Degrado Gomme, Pit Stop e Sezione Impostazioni "FISICA", 6. Modalità Carriera Predefinita (Calendario Fisso + 3 Preset), Deliverable Richiesti, Richiesta Pianificazione — PIANO PRE STEP 4

### Community 76 - "QualifyingManager.js"
Cohesion: 0.22
Nodes (13): buildQualifyingStandings(), canSkipQualifying(), computeSimulatedQualifyingLap(), createInitialQualifyingState(), finalizeQualifyingStage(), hashDriverStage(), isCarParkedInBox(), QUALIFYING_STAGE_IDS (+5 more)

### Community 77 - "TrackRecordsStorage.js"
Cohesion: 0.29
Nodes (15): buildEntry(), createEmptyTrackRecord(), evaluateLapRecord(), evaluateSectorRecord(), getLapFieldForMode(), getTrackRecord(), loadAllTrackRecords(), MIN_VALID_LAP_SEC (+7 more)

### Community 78 - "CarLiveryAndNumbers.js"
Cohesion: 0.19
Nodes (21): createDriverNumberDecalsAssembly(), FERRARI_ATLAS_TEX_CACHE, FERRARI_NUMBER_MATERIALS, FERRARI_SPONSOR_MATERIALS, getCachedDriverDecalMaterial(), getDriverNumberDecalTexture(), getFerrariNumbersAtlasTexture(), getRelativeLuminance() (+13 more)

### Community 79 - "._syncHomeScreen"
Cohesion: 0.18
Nodes (7): getCareerConstructorStandings(), getCareerDriverStandings(), getTheoreticalBestLap(), escapeAttr(), generateTeamEmblemSvg(), generateTrackOutlineSvg(), getTrackCornersCount()

### Community 80 - "4. Workflow Operativo (tutto in un colpo)"
Cohesion: 0.14
Nodes (13): 1. Ruolo & Obiettivo, 2. Problemi attuali da risolvere, 3. Vincoli & Regole Critiche (tassativi), 4. Workflow Operativo (tutto in un colpo), 5. Formato di Output, 6. Criteri di accettazione, A. Cupola celeste notturna procedurale (stelle, Luna, Via Lattea), B. Alone luminoso all'orizzonte (light pollution) (+5 more)

### Community 81 - "concrete_wall_007"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, concrete_wall_007

### Community 82 - "metal_plate"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, metal_plate

### Community 84 - "security_camera_01"
Cohesion: 0.40
Nodes (5): security_camera_01, draco, format, path, sizeBytes

### Community 85 - ".applySnapshot"
Cohesion: 0.38
Nodes (3): cloneCarTiming(), cloneQualifyingState(), cloneSessionTiming()

### Community 86 - "cars"
Cohesion: 0.33
Nodes (6): draco, path, sizeBytes, source, cars, alpine

### Community 87 - "verify-step4-cars.mjs"
Cohesion: 0.22
Nodes (12): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, TEAM_LIVERY_PROFILES (+4 more)

### Community 88 - "GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)"
Cohesion: 0.17
Nodes (12): 1. Stack Tecnico & Comandi Rapidi, 2. Architettura a Layer, 3. Struttura Completa del Progetto, 4. Contenuti & Gameplay, 5. Stato Attuale dei Lavori (Roadmap), 6. Regole d'Oro & Vincoli per Claude / Agenti, A. `PIANO A` *(ex `PIANO GRAFICA 3D`)* — Upgrade Asset 3D Ad Alta Risoluzione (dettaglio completo in [docs/PIANO_A.md](docs/PIANO_A.md)), C. `PIANO PRE STEP 4` (Pit Lane, Qualifiche dai Box, Bot Avanzati, Fisica Modulare & Carriera Fissa) (+4 more)

### Community 89 - "palm_tree"
Cohesion: 0.33
Nodes (6): optional, palm_tree, draco, format, path, sizeBytes

### Community 90 - "loadDynamicRacingLineMode"
Cohesion: 0.47
Nodes (5): getDynamicRacingLineModeConfig(), loadDynamicRacingLineMode(), normalizeDynamicRacingLineMode(), resolveStorage(), saveDynamicRacingLineMode()

### Community 91 - "main.js"
Cohesion: 0.14
Nodes (19): CAR_PHYSICS_CONFIG, FIXED_DT, LOCAL_PLAYER_ID, MAX_ACCUMULATED_TIME, SIMULATION_TICK_RATE, SURFACE_PHYSICS, TIRE_COMPOUND_IDS, TIRE_COMPOUNDS (+11 more)

### Community 92 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, assets:fetch-cc0, assets:import, build, dev, fetch-racelines, preview

### Community 94 - "normalizePhysicsSettings"
Cohesion: 0.23
Nodes (12): DEFAULT_DIFFICULTY_ID, DIFFICULTY_LEVELS, BOT_AI_MAX_LEVEL, BOT_AI_MIN_LEVEL, clamp(), loadPhysicsSettings(), normalizePhysicsSettings(), PHYSICS_SETTINGS_STORAGE_KEY (+4 more)

### Community 95 - "AeroAndTires.js"
Cohesion: 0.73
Nodes (5): clamp(), createInitialAeroTireState(), fitFreshTires(), getTireCompoundSpec(), updateAeroAndTires()

### Community 96 - "aston_martin"
Cohesion: 0.40
Nodes (5): draco, path, sizeBytes, source, aston_martin

### Community 97 - "NightSky"
Cohesion: 0.29
Nodes (6): NIGHT_SKY_PARAMS, computeGalacticBasis(), computeMoonDirection(), degToRad(), mulberry32(), NightSky

### Community 98 - "Crediti e Licenze Asset 3D"
Cohesion: 0.29
Nodes (5): 1. Texture PBR 2K — Poly Haven & AmbientCG (CC0 Public Domain), 2. HDRI Sky & Environment Reflections — Poly Haven (CC0 Public Domain), 3. Modelli 3D Natura, Pista & Officina — Poly Haven (CC0 Public Domain), 4. Monoposto, Piloti e Garage F1 — Sketchfab (CC-BY / CC-BY-NC-SA), Crediti e Licenze Asset 3D

### Community 99 - "Catalogo Verificato degli Asset 3D Trovati"
Cohesion: 0.29
Nodes (7): A. Monoposto delle 11 Scuderie F1 2026, B. Corpi dei Piloti 3D (Seduti in Abitacolo), C. Alberi, Erba e Natura Circostante (100% Download Automatico CC0), Catalogo Verificato degli Asset 3D Trovati, D. Pista Realistica & Strutture Bordo Pista (Download Automatico CC0), E. Garage F1 3D (`GARAGE & UPGRADE`), F. Pit Lane 3D, Box delle 11 Scuderie & Meccanici Pit Stop (Tutte le 24 Piste — Integrato con `PIANO PRE STEP 4`)

### Community 100 - "PIANO A — Upgrade Asset 3D Ad Alta Risoluzione (Monoposto 2026, Piloti, Natura, Piste PBR, Garage 3D & Pit Lane/Box 24 Piste)"
Cohesion: 0.29
Nodes (7): Architettura della Pipeline Asset 3D, Automated Tests, Goal Description, Manual Verification, PIANO A — Upgrade Asset 3D Ad Alta Risoluzione (Monoposto 2026, Piloti, Natura, Piste PBR, Garage 3D & Pit Lane/Box 24 Piste), User Review Required, Verification Plan

### Community 101 - "PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*"
Cohesion: 0.29
Nodes (5): Decisioni Confermate, Flusso Stati Carriera (`v3`), Obiettivo, PIANO B *(ex PIANO MODIFICHE PRE STEP 3)*, Stato Avanzamento Step

### Community 102 - "prompt-modifiche-random.md"
Cohesion: 0.29
Nodes (6): 1. Rimozione Sistema Soldi, Upgrade e Pulizia UI, 2. Gestione Carriera (Avvio, Blocco Scuderia, Reset e Storico), 3. Sezione Trofei e Premi Reali (Qualifiche + Gare), 4. Schermata Selezione Team (`TEAM SELECT`), 5. Schermata Selezione Pista (`TRACK SELECT`), Deliverable Richiesti (Step 0)

### Community 103 - "audi"
Cohesion: 0.40
Nodes (5): draco, path, sizeBytes, source, audi

### Community 104 - "cadillac"
Cohesion: 0.40
Nodes (5): draco, path, sizeBytes, source, cadillac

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

### Community 111 - "metal_tool_chest"
Cohesion: 0.40
Nodes (5): metal_tool_chest, draco, format, path, sizeBytes

### Community 112 - "steel_frame_shelves_01"
Cohesion: 0.40
Nodes (5): steel_frame_shelves_01, draco, format, path, sizeBytes

### Community 113 - "VirtualInputFilter.js"
Cohesion: 0.60
Nodes (4): VIRTUAL_INPUT_CONFIG, clamp(), moveTowards(), stepVirtualInput()

## Knowledge Gaps
- **5 isolated node(s):** `graphify explain`, `graphify path`, `graphify section`, `graphify-out/GRAPH_REPORT.md`, `graphify-out/wiki/index.md`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 561 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Cartella `src/`` connect `draco_wasm_wrapper.js` to `.startSession`, `MenuManager`, `main.js`, `SceneManager`, `initGame`, `queryTrackSurface`, `WorldState`, `AssetManager3D`, `.applySnapshot`, `TrackSurface.js`, `GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)`, `RoomManager`, `WeatherAndTireFx`?**
  _High betweenness centrality (0.261) - this node is a cross-community bridge._
- **Are the 178 inferred relationships involving `ha()` (e.g. with `ac()` and `Ad()`) actually correct?**
  _`ha()` has 178 INFERRED edges - model-reasoned connections that need verification._
- **What connects `graphify explain`, `graphify path`, `graphify section` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Prompt per Antigravity — Gioco di F1 realistico (web app 3D)` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `Yh()` connect `ma` to `Ka`, `draco_wasm_wrapper.js`, `ha`?**
  _High betweenness centrality (0.118) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ja()` (e.g. with `ha()` and `e()`) actually correct?**
  _`ja()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11333333333333333 - nodes in this community are weakly interconnected._