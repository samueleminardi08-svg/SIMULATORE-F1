# Graph Report - GIOCO F1  (2026-12-17)

## Corpus Check
- 217 files · ~389,757 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 103 file(s) not represented in the graph (top: .glb 83, .hdr 11, (none) 2)
- WARNING: 103 of 502 files seen (21%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 3133 nodes · 8313 edges · 190 communities (172 shown, 18 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 710 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7c0220b6`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Graphify Knowledge Graph Rules
- Prompt per Antigravity — Gioco di F1 realistico (web app 3D)
- NightLightingConfig.js
- MenuManager
- CarModel3D.js
- index.js
- WorldState
- DriverModel3D.js
- HudOverlay
- test_track.js
- math
- ha
- TrackRecordsStorage.js
- Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica
- CareerStorage.js
- draco_wasm_wrapper.js
- ma
- Ka
- .render
- draco_decoder.js
- c
- AssetManager3D
- SkyPresets.js
- queryTrackSurface
- DaySkyDome
- createWasm
- ExceptionInfo
- fetch-real-environment.mjs
- GarageScene3D
- fetch-real-racelines.mjs
- Barrel_01
- fern_02
- AccountStorage.js
- PitLaneManager.js
- TrackBuilder.js
- stage1_build_glove_and_sleeve.py
- callRuntimeCallbacks
- RoomManager
- CameraController
- driver_f1
- queryTrackSurface
- verify-step5-drivers.mjs
- gp_classic
- CarPhysics.js
- keybindings.js
- asset-catalog.mjs
- PitArchitecture3D.js
- prompt-traiettorie.md
- hdri
- TimingSystem.js
- f
- textures
- bmesh
- export_glove_uv_masks.py
- Importazione Modelli Sketchfab (Drop-in Automatico)
- build_f1_trophies.py
- cars
- WeatherAndTireFx
- math
- DynamicRacingLine
- fetch-real-elevation.mjs
- Catalogo Verificato degli Asset 3D Trovati
- emscripten_realloc_buffer
- intArrayFromString
- build_imposing_grandstands.py
- ScreenAoPass
- UiTheme.js
- WorldState.js
- prompt-correzione-mani.md
- stage2_bake_pbr_textures.py
- build-custom-asphalt-pbr.mjs
- Richiesta Pianificazione — PIANO PRE STEP 4
- Proposed Changes (Step-by-Step)
- main
- CarLiveryAndNumbers.js
- f1_2026_data.js
- ModalManager
- export-simulator-assets.mjs
- TrophyMuseumScene3D
- bld_modern_tower_b
- initGame
- run-tests.mjs
- verify-step4-cars.mjs
- GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)
- VirtualInputFilter.js
- cadillac
- PitLaneGeometry.js
- ref_node_fs
- helmet_base
- ma
- clamp
- PitLaneGeometry.js
- ref_node_fs
- mountRiggedGloveFromTemplate
- palm_tree
- w_abudhabi_hotel
- LoadingScreenManager
- audi
- TrophyMuseumScene3D.js
- haas
- mclaren
- mercedes
- racing_bulls
- red_bull
- williams
- TrackSurface.js
- bld_riviera_b
- TrackWater3D.js
- export-all-11-wheels.mjs
- ProceduralAudioEngine
- build-team-glove-liveries.mjs
- dhl_fastest_lap
- garage
- nature
- fia_wcc
- prompt-correzione-piste.md
- TrackFloodlights
- ferrari
- grandstand_main
- SceneManager
- grandstand_open
- fia_wdc
- Gt7ToneMapping.js
- apply-openf1-elevation.mjs
- power_box_01
- modular_chainlink_fence
- sponsor_bridge
- realRacelines.js
- PhysicsDiagnostics.js
- gp_chalice
- AdaptiveQualityController
- bld_chalet_alpine
- gp_modern
- bld_historic_euro
- gp_monaco
- bld_modern_tower_a
- import-rodin-glbs.mjs
- bld_vegas_resort
- paddock_hospitality
- prepare_rodin_asset.py
- export-track-structures.mjs
- fir_tree_01
- grandstand_bay
- grandstand_street
- grass_medium_01
- island_tree_01
- marshal_post
- mediterranean_cypress
- namaqualand_boulder_02
- palm_tree_lod1
- pine_tree_01
- pine_tree_lod1
- rock_moss_set_01
- tree_small_02
- street_lamp_01
- tecpro_barrier
- tire_barrier
- tv_camera_tower
- yacht_luxury
- WeatherAndTireFx.js
- bld_media_center
- PitArchitecture3D.js
- generate_f1_2026_tracks.mjs
- prompt-modifiche-random.md
- SoftSunShadow.js
- alpine
- asphalt_track
- fir_tree_lod1
- security_camera_01
- Crediti e Licenze Asset 3D
- getTrackRecord
- bahrain.js
- MenuManager.js
- TrackMapHud
- 1. Stabilità Core, Zero Freeze e Affidabilità Input
- .applySnapshot
- bld_riviera_a
- bld_skyline_campus
- footbridge_arch
- bld_paddock_club
- steel_frame_shelves_01
- pirelli_pole
- monaco.js
- shanghai.js

## God Nodes (most connected - your core abstractions)
1. `ha()` - 234 edges
2. `ja()` - 144 edges
3. `initGame()` - 123 edges
4. `runAllTests()` - 113 edges
5. `Ka()` - 94 edges
6. `v()` - 79 edges
7. `SceneManager` - 74 edges
8. `Na()` - 61 edges
9. `MenuManager` - 59 edges
10. `HudOverlay` - 56 edges

## Surprising Connections (you probably didn't know these)
- `6. Regole d'Oro & Vincoli per Claude / Agenti` --references--> `AssetManager3D`  [INFERRED]
  README.md → src/rendering/AssetManager3D.js
- `[MODIFY] [SceneManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SceneManager.js)` --references--> `ScreenAoPass`  [INFERRED]
  docs/PIANO_BONIFICA_TOTALE.md → src/rendering/ScreenAoPass.js
- `[MODIFY] [PitLaneManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/PitLaneManager.js), [BotController.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ai/BotController.js) & [QualifyingManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/QualifyingManager.js)` --references--> `handleAutoPitBoxControl()`  [INFERRED]
  docs/PIANO_BONIFICA_TOTALE.md → src/race/PitLaneManager.js
- `[MODIFY] [PitArchitecture3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitArchitecture3D.js) & [TrackBuilder.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackBuilder.js)` --references--> `sculptGrassGeometry()`  [INFERRED]
  docs/PIANO_BONIFICA_TOTALE.md → src/tracks/TrackBuilder.js
- `2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`)` --references--> `mountRiggedGloveFromTemplate()`  [INFERRED]
  PROMPT/prompt-correzione-mani-2.md → src/cars/DriverModel3D.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Graphify Query CLI Commands** — claude_graphify_query, claude_graphify_path, claude_graphify_explain, claude_graphify_section [EXTRACTED 1.00]

## Communities (190 total, 18 thin omitted)

### Community 0 - "Graphify Knowledge Graph Rules"
Cohesion: 0.24
Nodes (10): graphify-out/graph.json, graphify-out/GRAPH_REPORT.md, Graphify Knowledge Graph Rules, graphify explain, graphify-out/, graphify path, graphify query, graphify section (+2 more)

### Community 1 - "Prompt per Antigravity — Gioco di F1 realistico (web app 3D)"
Cohesion: 0.13
Nodes (14): 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Scelte tecniche già decise, 4.1 Modalità di gioco, 4.2 Weekend di gara (carriera e multigiocatore), 4.3 Tempi e micro settori, 4.4 Vetture, piste e piloti, 4.5 Fisica realistica (+6 more)

### Community 2 - "NightLightingConfig.js"
Cohesion: 0.12
Nodes (17): AUTO_QUALITY_FALLBACK, DEFAULT_NIGHT_QUALITY, FLOODLIGHT_PARAMS, getNightCircuitProfile(), loadSavedNightQuality(), NIGHT_CIRCUIT_PROFILES, NIGHT_QUALITY_LEVELS, NIGHT_QUALITY_ORDER (+9 more)

### Community 3 - "MenuManager"
Cohesion: 0.12
Nodes (5): [MODIFY] [MenuManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/ui/MenuManager.js), updateCareerProfile(), escapeHtml(), hexToRgb(), MenuManager

### Community 4 - "CarModel3D.js"
Cohesion: 0.06
Nodes (55): AI_DISTANT_HIDE_MATERIALS, AI_SKIP_BODY_MATERIALS, buildTemplateFromGltfScene(), calibrateCarPbrMaterial(), CAR_LOD1_PROMISES, CAR_LOD1_REGISTRY, CAR_TEMPLATE_PROMISES, CAR_TEMPLATE_REGISTRY (+47 more)

### Community 5 - "index.js"
Cohesion: 0.07
Nodes (22): ABU_DHABI_TRACK_DATA, AUSTIN_TRACK_DATA, AUSTRIA_TRACK_DATA, BAKU_TRACK_DATA, BARCELONA_TRACK_DATA, HUNGARORING_TRACK_DATA, DEFAULT_TRACK_ID, INTERLAGOS_TRACK_DATA (+14 more)

### Community 6 - "WorldState"
Cohesion: 0.12
Nodes (9): physicsSettingsFromLegacyDifficulty(), WorldState, createInitialPitLaneState(), canSkipQualifying(), getQualifyingStageDuration(), voteSkipQualifying(), createInitialRaceState(), updateRaceState() (+1 more)

### Community 7 - "DriverModel3D.js"
Cohesion: 0.04
Nodes (70): 1. Mesh Organica Continua di Guanti + Polsini + Avambracci (`src/cars/DriverModel3D.js`), _animDeltaEuler, _animDeltaHandQuat, _animDeltaParentQuat, _animOffsetVec, applyBoneHandDelta(), applyStaticClosedGripPose(), buildDriverBundleFromGltfScene() (+62 more)

### Community 8 - "HudOverlay"
Cohesion: 0.07
Nodes (27): buildQualifyingStandings(), computeSimulatedQualifyingLap(), createInitialQualifyingState(), _driverByIdMap, finalizeQualifyingStage(), hashDriverStage(), isCarParkedInBox(), isDriverEliminatedInQualifying() (+19 more)

### Community 10 - "math"
Cohesion: 0.10
Nodes (20): apply_finger_and_thumb_pose(), apply_twist_free_thumb_chain(), swing_bone_toward(), bake_team_steer_action(), solve_and_store(), build_armature_and_skin(), build_bone_basis(), compute_hand_rest_target_matrix() (+12 more)

### Community 11 - "ha"
Cohesion: 0.04
Nodes (89): c(), ha(), Ae(), ag(), ah(), Ba(), Be(), bg() (+81 more)

### Community 13 - "TrackRecordsStorage.js"
Cohesion: 0.20
Nodes (20): buildEntry(), createEmptyTrackRecord(), evaluateLapRecord(), evaluateSectorRecord(), getLapFieldForMode(), loadAllTrackRecords(), memoryFallbackByKey, MIN_VALID_LAP_SEC (+12 more)

### Community 14 - "Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica"
Cohesion: 0.08
Nodes (23): 10. Vincoli importanti, 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Modifica 1 — Pop up al centro dello schermo, 4. Modifica 2 — Animazioni fluide, 5. Modifica 3 — Finestra tempi / delta / nomi più lunga in verticale, 6.1 Linguaggio visivo da riprodurre, 6.2 Schermate di riferimento (adattale alle mie modalità e funzioni già esistenti) (+15 more)

### Community 15 - "CareerStorage.js"
Cohesion: 0.13
Nodes (38): getActiveAccount(), CAREER_SCHEMA_VERSION, CAREER_STORAGE_KEY, clampByte(), clampCareerRoundIndex(), clampPos(), clampUnit(), computeLifetimeStatsFromCompletedCareers() (+30 more)

### Community 18 - "ma"
Cohesion: 0.13
Nodes (46): Ab(), ac(), Bb(), bc(), $c(), Cb(), cc(), Cf() (+38 more)

### Community 19 - "Ka"
Cohesion: 0.24
Nodes (34): $b(), de(), Fa(), gb(), Gd(), $h(), he(), Ib() (+26 more)

### Community 20 - ".render"
Cohesion: 0.10
Nodes (5): clamp(), createChevronTexture(), PitGuideOverlay3D, smoothstep01(), PitStopAnimator3D

### Community 21 - "draco_decoder.js"
Cohesion: 0.08
Nodes (24): AttributeOctahedronTransform(), AttributeQuantizationTransform(), AttributeTransformData(), castObject(), Decoder(), DecoderBuffer(), destroy(), DracoFloat32Array() (+16 more)

### Community 22 - "c"
Cohesion: 0.20
Nodes (26): Db(), Eb(), Gc(), If(), jc(), Jf(), Lf(), Mf() (+18 more)

### Community 23 - "AssetManager3D"
Cohesion: 0.08
Nodes (15): 1. Ruolo & Obiettivo, 2. Problemi attuali da risolvere, 3. Vincoli & Regole Critiche (tassativi), 4. Workflow Operativo (tutto in un colpo), 5. Formato di Output, 6. Criteri di accettazione, A. Cupola celeste notturna procedurale (stelle, Luna, Via Lattea), B. Alone luminoso all'orizzonte (light pollution) (+7 more)

### Community 24 - "SkyPresets.js"
Cohesion: 0.14
Nodes (14): DAY_TRACK_RANDOM_POOL, DEFAULT_SKY_PRESET_OPTION, getNextWeatherCyclePreset(), getPhysicalAtmosphereParams(), getSkyPresetById(), isNightCircuit(), NIGHT_CIRCUIT_IDS, NIGHT_TRACK_RANDOM_POOL (+6 more)

### Community 25 - "queryTrackSurface"
Cohesion: 0.14
Nodes (23): [NEW] `src/tracks/TrackProps3D.js`, `src/tracks/RealEnvironmentLoader.js`, `scripts/fetch-real-environment.mjs`, `scripts/export-grandstand-glb.mjs` & [MODIFY] `src/tracks/TrackBuilder.js`, 1. Calibrazione Colori Realistica, HDR & Bloom Selettivo (`SceneManager.js` / `SkyPresets.js` / `TrackBuilder.js`), 2. Nitidezza Pista da Lontano e Eliminazione Aliasing/Sfocatura (`TrackBuilder.js` / `AssetManager3D.js` / `SceneManager.js`), 3. Rimozione Corpo Pilota e Caschi Personalizzati + Mani Realistiche sul Volante (`DriverModel3D.js` / `CarModel3D.js` / `GarageScene3D.js` / `manifest.json`), 4. Cartelli Distanza Frenata a Bordo Pista (`200m`, `150m`, `100m`, `50m`) (`TrackProps3D.js` / `TrackBuilder.js`), Verifica Finale, installDebugBridge(), upgradeToPhysicalMaterial() (+15 more)

### Community 26 - "DaySkyDome"
Cohesion: 0.12
Nodes (3): setAsphaltWetProbe(), WetReflectionProbe, DaySkyDome

### Community 27 - "createWasm"
Cohesion: 0.16
Nodes (17): abort(), _abort(), addOnInit(), addRunDependency(), assert(), createWasm(), instantiateArrayBuffer(), instantiateAsync() (+9 more)

### Community 29 - "fetch-real-environment.mjs"
Cohesion: 0.09
Nodes (36): buildAlignedDemGrid(), buildCuratedWaterPolygons(), CACHE_ELEV_DIR, CACHE_GEO_DIR, CACHE_OSM_DIR, CACHE_OSM_V4_DIR, computeOrientedBox(), __dirname (+28 more)

### Community 30 - "GarageScene3D"
Cohesion: 0.09
Nodes (12): createDarkStudioFloorTexture(), createLowPolyWallMesh(), GarageScene3D, _GS_BASE_LOOK, _GS_BASE_POS, _GS_FWD, _GS_RIGHT, _GS_TARGET_LOOK (+4 more)

### Community 31 - "fetch-real-racelines.mjs"
Cohesion: 0.17
Nodes (29): alignClosedLoopToTarget(), BUNDLE_OUT_FILE, clamp(), __dirname, encodeFloatToInt16B64(), extractFromOpenF1(), extractFromTumftm(), fetchOpenF1SessionsPool() (+21 more)

### Community 32 - "Barrel_01"
Cohesion: 0.33
Nodes (6): draco, format, path, sizeBytes, track, Barrel_01

### Community 33 - "fern_02"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fern_02

### Community 34 - "AccountStorage.js"
Cohesion: 0.21
Nodes (26): ACCOUNT_KEY_PREFIX, ACCOUNTS_REGISTRY_KEY, clearAccountNamespaceKeys(), completeAccountOnboarding(), createDefaultPersonalAccount(), createEmptyAccountQuickStats(), createPersonalAccount(), deletePersonalAccount() (+18 more)

### Community 35 - "PitLaneManager.js"
Cohesion: 0.07
Nodes (58): BRAKE_CHECK_DISTANCES, _candLanes, computeBotInput(), deterministicHash01(), _exitTrackQueryScratch, _nearbyDelta, _nearbyLat, _nearbySpeed (+50 more)

### Community 36 - "TrackBuilder.js"
Cohesion: 0.11
Nodes (40): __dirname, ENV_DIR, computeStartingGridTransforms(), refreshTrackAsphaltMask(), getPitSampleWorldXZ(), getCachedRealEnvironmentData(), BIOME_PRESETS, getTrackBiomeConfig() (+32 more)

### Community 37 - "stage1_build_glove_and_sleeve.py"
Cohesion: 0.18
Nodes (13): apply_subtle_wrist_regularization(), arm_center_at(), bisect_keep_side(), decimate_clean(), duplicate_mesh_obj(), main(), render_stage1_previews(), sculpt_glove_highpoly() (+5 more)

### Community 38 - "callRuntimeCallbacks"
Cohesion: 0.32
Nodes (8): addOnPostRun(), addOnPreRun(), callRuntimeCallbacks(), initRuntime(), postRun(), preRun(), run(), doRun()

### Community 39 - "RoomManager"
Cohesion: 0.16
Nodes (7): runAllTests(), generateRoomCode(), getBrokerPeerId(), loadPeerClass(), normalizeRoomCode(), PEER_ICE_CONFIG, RoomManager

### Community 41 - "driver_f1"
Cohesion: 0.18
Nodes (11): draco, path, sizeBytes, source, drivers, driver_f1, f1_racing_gloves, draco (+3 more)

### Community 42 - "queryTrackSurface"
Cohesion: 0.11
Nodes (34): applyLeafShading(), applyTreePartLeafShading(), LEAF_ALPHA_PER_MIP, LEAF_SPECULAR_SCALE, LEAF_VERTICAL_AO_MIN, applyTracksideWetness(), resolveWetKind(), computeTrackLandmarkExclusionZones() (+26 more)

### Community 43 - "verify-step5-drivers.mjs"
Cohesion: 0.16
Nodes (17): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, computeVisualSteeringWheelAngle() (+9 more)

### Community 44 - "gp_classic"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_classic

### Community 45 - "CarPhysics.js"
Cohesion: 0.25
Nodes (17): ADVANCED_PHYSICS_CONFIG, clamp(), computePacejkaBrakeEfficiency(), computeWheelThermalGrip(), createInitialAeroTireState(), ensureAeroTireFields(), fitFreshTires(), getStaticWheelLoads() (+9 more)

### Community 46 - "keybindings.js"
Cohesion: 0.11
Nodes (24): applyHudLayoutToBody(), cycleHudLayoutId(), DEFAULT_HUD_LAYOUT_ID, getHudLayoutConfig(), HUD_LAYOUT_STORAGE_KEY, HUD_LAYOUTS, LAYOUT_MAP, normalizeHudLayoutId() (+16 more)

### Community 47 - "asset-catalog.mjs"
Cohesion: 0.11
Nodes (28): AMBIENTCG_TEXTURES, findExistingFile(), inspectGlbJsonChunk(), inspectGltfMetadata(), POLYHAVEN_HDRIS, POLYHAVEN_MODELS, POLYHAVEN_TEXTURES, rebuildManifestAndCredits() (+20 more)

### Community 48 - "PitArchitecture3D.js"
Cohesion: 0.17
Nodes (14): _inflightPromises, loadRealRacelineData(), _racelineCache, toFloat32OrNull(), assetManager3D, CORNER_DEFS, createAnatomicalMechanic(), createPitStopRig() (+6 more)

### Community 49 - "prompt-traiettorie.md"
Cohesion: 0.40
Nodes (4): 1. Base Dati: Estrazione e Mappatura delle Traiettorie Ideali Reali, 2. IA dei Bot: Traiettoria Ideale + Consapevolezza Spaziale + Personalità (Sempre Attiva), 3. Traiettoria Dinamica Visiva per il Giocatore (`DynamicRacingLine.js`) — Disattivabile nelle Impostazioni, Verifica Finale

### Community 50 - "hdri"
Cohesion: 0.15
Nodes (13): hdri, clear_day, cloudy_sunset, dry, heavy_rain, night, night_clear, overcast (+5 more)

### Community 51 - "TimingSystem.js"
Cohesion: 0.14
Nodes (26): [MODIFY] [TimingSystem.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/race/TimingSystem.js), TIMING_CONFIG, buildSplitTimes(), clamp(), computeBaselineSectors(), createCarTimingState(), evaluateFiaTrackLimits(), finalizeSector() (+18 more)

### Community 52 - "f"
Cohesion: 0.09
Nodes (30): Bf(), Lg(), mh(), Ph(), Yh(), B(), C(), D() (+22 more)

### Community 53 - "textures"
Cohesion: 0.07
Nodes (29): diff, nor_gl, rough, diff, nor_gl, rough, diff, nor_gl (+21 more)

### Community 54 - "bmesh"
Cohesion: 0.35
Nodes (22): add_cylinder(), box_uv(), build_chalet_alpine(), build_footbridge_arch(), build_historic_euro(), build_lod1_tree_from_source(), build_marshal_post(), build_media_center() (+14 more)

### Community 55 - "export_glove_uv_masks.py"
Cohesion: 0.20
Nodes (8): bake_emit_map(), main(), make_norm_shader(), build(), make_pos_shader(), build(), sample_uv_frame_at(), select_only()

### Community 56 - "Importazione Modelli Sketchfab (Drop-in Automatico)"
Cohesion: 0.50
Nodes (3): Importazione Modelli Sketchfab (Drop-in Automatico), Monoposto F1 2026 (11 Scuderie), Piloti, Garage e Prop Opzionali

### Community 57 - "build_f1_trophies.py"
Cohesion: 0.26
Nodes (22): add_box(), add_cylinder(), build_dhl_fastest_lap_award(), build_fia_wcc_trophy(), build_fia_wdc_trophy(), build_gp_chalice(), build_gp_classic(), build_gp_materials() (+14 more)

### Community 58 - "cars"
Cohesion: 0.21
Nodes (12): draco, path, sizeBytes, source, cars, aston_martin, carsLod1, aston_martin (+4 more)

### Community 60 - "math"
Cohesion: 0.13
Nodes (20): apply_all_transforms(), build_crossed_cards_mesh(), clear_scene(), decimate_object_to_tris(), extract_submesh_numpy(), get_world_bbox(), log(), main() (+12 more)

### Community 61 - "DynamicRacingLine"
Cohesion: 0.14
Nodes (9): sampleRacingLineAtArcDistance(), buildCornerWeights(), buildSmoothedCurvature(), clamp(), computePlayerCurveCaps(), DynamicRacingLine, interpolateTrackElevation(), samplePeriodicArray() (+1 more)

### Community 62 - "fetch-real-elevation.mjs"
Cohesion: 0.24
Nodes (10): CACHE_ELEV_DIR, CACHE_GEO_DIR, __dirname, fetchElevationsBatch(), fetchGeoJson(), main(), processTrack(), ROOT (+2 more)

### Community 63 - "Catalogo Verificato degli Asset 3D Trovati"
Cohesion: 0.14
Nodes (14): A. Monoposto delle 11 Scuderie F1 2026, Architettura della Pipeline Asset 3D, Automated Tests, B. Corpi dei Piloti 3D (Seduti in Abitacolo) & Caschi Reali Sketchfab, C. Alberi, Erba e Natura Circostante (100% Download Automatico CC0), Catalogo Verificato degli Asset 3D Trovati, D. Pista Realistica & Strutture Bordo Pista (Download Automatico CC0), E. Garage F1 3D (`GARAGE & UPGRADE`) (+6 more)

### Community 64 - "emscripten_realloc_buffer"
Cohesion: 0.50
Nodes (4): emscripten_realloc_buffer(), _emscripten_resize_heap(), getHeapMax(), updateMemoryViews()

### Community 65 - "intArrayFromString"
Cohesion: 0.50
Nodes (4): ensureString(), intArrayFromString(), lengthBytesUTF8(), stringToUTF8Array()

### Community 66 - "build_imposing_grandstands.py"
Cohesion: 0.44
Nodes (10): add_box(), add_uv_panel(), build_grandstand_main(), build_grandstand_open(), build_grandstand_street(), build_sponsor_bridge(), build_tiered_crowd_slope(), finalize_and_export() (+2 more)

### Community 67 - "ScreenAoPass"
Cohesion: 0.16
Nodes (5): AoCompositeEffect, createBlurMaterial(), createOcclusionMaterial(), SAO_CONFIG, ScreenAoPass

### Community 68 - "UiTheme.js"
Cohesion: 0.13
Nodes (20): clampByte(), DEFAULT_KEY_HINTS, escapeAttr(), generateDriverPortraitFallbackDataUri(), generateLowPolyBackgroundSvg(), generateTeamEmblemSvg(), generateTrackOutlineSvg(), getDriverPhotoUrl() (+12 more)

### Community 69 - "WorldState.js"
Cohesion: 0.09
Nodes (27): CAMERA_MODES, CAR_PHYSICS_CONFIG, FIXED_DT, LOCAL_PLAYER_ID, MAX_ACCUMULATED_TIME, SIMULATION_TICK_RATE, SURFACE_PHYSICS, TIRE_COMPOUND_IDS (+19 more)

### Community 71 - "prompt-correzione-mani.md"
Cohesion: 0.50
Nodes (3): 2. Vera Cinematica Inversa (IK) Avambracci in Sterzata & Micro-Vibrazioni (`DriverModel3D.js` / `CarModel3D.js`), 3. Animazioni Naturali Dita su Pulsanti & Palette (Compatibili con gli Hook Esistenti), 4. Verifica Finale & Controllo Visivo

### Community 72 - "stage2_bake_pbr_textures.py"
Cohesion: 0.13
Nodes (13): assign_gltf_pbr_material(), bake_pass(), build_glove_bake_shader(), build_knit_lattice_nodes(), build_sleeve_bake_shader(), main(), mix_float(), mix_rgba() (+5 more)

### Community 73 - "build-custom-asphalt-pbr.mjs"
Cohesion: 0.31
Nodes (9): clamp(), main(), mulberry32(), OUT_DIR, ROOT, sampleTransform(), SOURCE_PATH, synthesizeToroidalLayer() (+1 more)

### Community 75 - "Richiesta Pianificazione — PIANO PRE STEP 4"
Cohesion: 0.22
Nodes (8): 1. Pit Lane, Box Scuderie e Aggiornamento Piano 3D, 2. Interfaccia (HUD), Minimappe e Transizioni, 3. Nuovo Flusso Qualifiche (Q1 → Q2 → Q3 → Griglia di Gara), 4. Miglioramento Bot e Valutazione IA, 5. Fisica: Degrado Gomme, Pit Stop e Sezione Impostazioni "FISICA", 6. Modalità Carriera Predefinita (Calendario Fisso + 3 Preset), Deliverable Richiesti, Richiesta Pianificazione — PIANO PRE STEP 4

### Community 76 - "Proposed Changes (Step-by-Step)"
Cohesion: 0.15
Nodes (13): [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/SceneManager.js`, `src/rendering/GarageScene3D.js` & `src/ui/MenuManager.js`, [MODIFY] `src/rendering/GarageScene3D.js`, [MODIFY] `src/tracks/TrackBuilder.js`, `src/rendering/PitStopAnimator3D.js`, `scripts/import-and-optimize-glbs.mjs` & `public/assets/3d/manifest.json`, [NEW] `src/cars/CarLiveryAndNumbers.js`, [NEW] `src/cars/DriverModel3D.js` & [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/GarageScene3D.js`, `src/rendering/AssetManager3D.js`, Proposed Changes (Step-by-Step), Step 1 — Infrastruttura Asset 3D, Loader Draco/HDRI e Download Automatico CC0 *(COMPLETATO)*, Step 2 — Pista Realistica PBR 2K + Cielo & Riflessi HDRI (24 Circuiti) *(COMPLETATO)* (+5 more)

### Community 77 - "main"
Cohesion: 0.23
Nodes (16): ASSETS_ROOT, createGltfNodeIO(), __dirname, downloadAmbientCgTexture(), downloadPolyHavenHdri(), downloadPolyHavenModel(), downloadPolyHavenTexture(), downloadToFile() (+8 more)

### Community 78 - "CarLiveryAndNumbers.js"
Cohesion: 0.18
Nodes (22): createDriverNumberDecalsAssembly(), extractConformalNumberGeometries(), FERRARI_ATLAS_TEX_CACHE, FERRARI_NUMBER_MATERIALS, FERRARI_SPONSOR_MATERIALS, getCachedDriverDecalMaterial(), getDriverNumberDecalTexture(), getFerrariNumbersAtlasTexture() (+14 more)

### Community 79 - "f1_2026_data.js"
Cohesion: 0.18
Nodes (10): F1_AWARD_ORDER, F1_AWARDS, formatAwardsSummary(), SIM_POINTS_BY_POSITION, CAREER_WEEKEND_PRESET_LIST, CAREER_WEEKEND_PRESETS, DEFAULT_CAREER_PRESET_ID, F1_2026_DRIVERS (+2 more)

### Community 80 - "ModalManager"
Cohesion: 0.20
Nodes (4): isElement(), isHtmlBtn(), isHtmlEl(), ModalManager

### Community 81 - "export-simulator-assets.mjs"
Cohesion: 0.20
Nodes (13): BLENDER_SCRIPT, __dirname, generateAllTextures(), generateFacadeTexture(), generateMaterialTile(), main(), mulberry32(), OUT_BLD_DIR (+5 more)

### Community 82 - "TrophyMuseumScene3D"
Cohesion: 0.09
Nodes (4): createMuseumStoneFloorTexture(), formatCareerShortLabel(), makeCanvasTexture(), TrophyMuseumScene3D

### Community 84 - "bld_modern_tower_b"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_modern_tower_b

### Community 85 - "initGame"
Cohesion: 0.15
Nodes (3): InputManager, initGame(), quickReturnCarToPitEntry()

### Community 86 - "run-tests.mjs"
Cohesion: 0.06
Nodes (59): three, __dirname, ROOT, advanceAsphaltWetTime(), applyAsphaltSheenAndWet(), BRAKING_ALBEDO, buildUnrolledWakeSumGlsl(), buildUnrolledWetLampGlsl() (+51 more)

### Community 87 - "verify-step4-cars.mjs"
Cohesion: 0.20
Nodes (13): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, TEAM_LIVERY_PROFILES (+5 more)

### Community 88 - "GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)"
Cohesion: 0.14
Nodes (14): 1. Stack Tecnico & Comandi Rapidi, 2. Architettura a Layer, 3. Struttura Completa del Progetto, 4. Contenuti & Gameplay, 5. Stato Attuale dei Lavori (Roadmap), 6. Regole d'Oro & Vincoli per Claude / Agenti, A. `PIANO A` *(ex `PIANO GRAFICA 3D`)* — Upgrade Asset 3D Ad Alta Risoluzione (dettaglio completo in [docs/PIANO_A.md](docs/PIANO_A.md)), B. `PIANO SUB-STEP 2` (Realismo Visivo Monoposto, Particelle & Cieli HDRI — 100% Estetico) (+6 more)

### Community 89 - "VirtualInputFilter.js"
Cohesion: 0.60
Nodes (4): VIRTUAL_INPUT_CONFIG, clamp(), moveTowards(), stepVirtualInput()

### Community 90 - "cadillac"
Cohesion: 0.53
Nodes (6): draco, path, sizeBytes, source, cadillac, cadillac

### Community 91 - "PitLaneGeometry.js"
Cohesion: 0.27
Nodes (4): clamp(), PIT_MAP_ACTIVE_STATES, PitLaneMapHud, TEAM_SHORT_TAGS

### Community 92 - "ref_node_fs"
Cohesion: 0.07
Nodes (37): devDependencies, draco3dgltf@^1.5.9, @gltf-transform/core@^4.5.1, @gltf-transform/extensions@^4.5.1, @gltf-transform/functions@^4.5.1, meshoptimizer@^1.3.0, sharp@^0.35.5, vite@^6.0.0 (+29 more)

### Community 94 - "helmet_base"
Cohesion: 0.12
Nodes (16): draco, path, sizeBytes, source, helmets, helmet_base, norris, verstappen (+8 more)

### Community 95 - "ma"
Cohesion: 0.20
Nodes (26): $a(), Aa(), Ad(), ai(), Bd(), Cd(), $d(), Da() (+18 more)

### Community 96 - "clamp"
Cohesion: 0.17
Nodes (16): createF1CarMesh(), createWheelAssembly(), getSharedAiLod2Assets(), getSharedContactShadowTexture(), isAiSkipBodyRole(), createCockpitSteeringOverlay(), getCachedGlbSidewallMaterial(), getCachedGlbTreadMaterial() (+8 more)

### Community 97 - "PitLaneGeometry.js"
Cohesion: 0.20
Nodes (20): COMPACT_STREET_SPEC, DEFAULT_PIT_LANE_SPEC, getPitLaneConfig(), PIT_ARCHITECTURE_STYLES, PIT_LANE_CONFIG_BY_TRACK, WIDE_PERMANENT_SPEC, buildPitLaneData(), buildUnderpassSplinePoints() (+12 more)

### Community 98 - "ref_node_fs"
Cohesion: 0.20
Nodes (11): FETCH_HEADERS, fetchWikiImageUrl(), main(), OUT_DIR, processDriver(), WIKI_TITLES_BY_DRIVER_ID, addEnergy(), buildGaussianKernel() (+3 more)

### Community 99 - "mountRiggedGloveFromTemplate"
Cohesion: 0.33
Nodes (5): 1. Correzione Cinematica IK, Postura F1 e Sterzata (`DriverModel3D.js` / `CarModel3D.js`), 2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`), 3. Materiale Nomex Opaco sul Percorso GLB/Studio (`DriverModel3D.js`), 4. Micro-vibrazioni Dinamiche (Solo Verifica, Non Alterare), Verifica Finale

### Community 100 - "palm_tree"
Cohesion: 0.33
Nodes (6): optional, palm_tree, draco, format, path, sizeBytes

### Community 101 - "w_abudhabi_hotel"
Cohesion: 0.33
Nodes (6): w_abudhabi_hotel, landmarks, draco, format, path, sizeBytes

### Community 102 - "LoadingScreenManager"
Cohesion: 0.31
Nodes (3): LoadingScreenManager, nextAnimationFrame(), sleepMs()

### Community 103 - "audi"
Cohesion: 0.53
Nodes (6): draco, path, sizeBytes, source, audi, audi

### Community 104 - "TrophyMuseumScene3D.js"
Cohesion: 0.24
Nodes (12): ALL_TROPHY_IDS, drawGpSlotPlaque(), drawPedestalPlaque(), drawRoundedRect(), drawWallBannerTexture(), fitText(), formatCareerWinHeadline(), GP_TIER_COLORS (+4 more)

### Community 105 - "haas"
Cohesion: 0.53
Nodes (6): haas, haas, draco, path, sizeBytes, source

### Community 106 - "mclaren"
Cohesion: 0.53
Nodes (6): mclaren, mclaren, draco, path, sizeBytes, source

### Community 107 - "mercedes"
Cohesion: 0.53
Nodes (6): mercedes, mercedes, draco, path, sizeBytes, source

### Community 108 - "racing_bulls"
Cohesion: 0.53
Nodes (6): racing_bulls, racing_bulls, draco, path, sizeBytes, source

### Community 109 - "red_bull"
Cohesion: 0.53
Nodes (6): red_bull, red_bull, draco, path, sizeBytes, source

### Community 110 - "williams"
Cohesion: 0.53
Nodes (6): williams, williams, draco, path, sizeBytes, source

### Community 111 - "TrackSurface.js"
Cohesion: 0.16
Nodes (15): 4. Yas Marina Pit Lane & Tunnel Reale 1:1 + Fix Monaco & Griglie 24 Piste, [MODIFY] [Collisions.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/physics/Collisions.js), [MODIFY] [PitArchitecture3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitArchitecture3D.js) & [TrackBuilder.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackBuilder.js), [MODIFY] [PitLaneConfig.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitLaneConfig.js), [MODIFY] [PitLaneGeometry.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitLaneGeometry.js), [MODIFY] [TrackSurface.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackSurface.js), COLLISION_CONFIG, applyWallBounce() (+7 more)

### Community 112 - "bld_riviera_b"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_riviera_b

### Community 113 - "TrackWater3D.js"
Cohesion: 0.31
Nodes (12): asphaltWetUniforms, applyStructureDetail(), chainMaterialOnBeforeCompile(), sampleRawTerrainGrid(), sculptGrassGeometry(), buildTrackWater3D(), buildWaterPolygonGeometry(), createAdvancedWaterMaterial() (+4 more)

### Community 114 - "export-all-11-wheels.mjs"
Cohesion: 0.27
Nodes (10): ALL_11_TEAMS, analyzeWheelGeometry(), createDracoIO(), __dirname, __filename, getOutDir(), loadGlbAsThreeGroup(), main() (+2 more)

### Community 116 - "build-team-glove-liveries.mjs"
Cohesion: 0.18
Nodes (16): blendLogoSublimated(), clamp(), crispBand(), __dirname, __filename, LOGOS_DIR, main(), MANIFEST_PATH (+8 more)

### Community 117 - "dhl_fastest_lap"
Cohesion: 0.29
Nodes (7): draco, format, path, sizeBytes, models, trophies, dhl_fastest_lap

### Community 118 - "garage"
Cohesion: 0.18
Nodes (11): draco, format, path, sizeBytes, Drill_01, metal_tool_chest, draco, format (+3 more)

### Community 119 - "nature"
Cohesion: 0.33
Nodes (6): draco, format, path, sizeBytes, nature, deciduous_tree_lod1

### Community 120 - "fia_wcc"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fia_wcc

### Community 121 - "prompt-correzione-piste.md"
Cohesion: 0.40
Nodes (4): 1. Acquisizione Dati Reali (Tutte le Piste), 2. Audit Automatico su Tutte le 24 Piste (Approccio Delta), 3. Correzione Mirata dei Soli Tracciati Difettosi, 4. Verifica Finale

### Community 122 - "TrackFloodlights"
Cohesion: 0.24
Nodes (3): computeFloodlightTowers(), createLightPoolTexture(), TrackFloodlights

### Community 123 - "ferrari"
Cohesion: 0.53
Nodes (6): ferrari, ferrari, draco, path, sizeBytes, source

### Community 124 - "grandstand_main"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_main

### Community 126 - "grandstand_open"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_open

### Community 127 - "fia_wdc"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fia_wdc

### Community 128 - "Gt7ToneMapping.js"
Cohesion: 0.06
Nodes (40): dependencies, peerjs@^1.5.5, postprocessing@^6.39.6, three@0.187.0, tweakpane@^4.0.5, peerjs, postprocessing, tweakpane (+32 more)

### Community 129 - "apply-openf1-elevation.mjs"
Cohesion: 0.20
Nodes (14): align2DLocalToOpenF1(), CACHE_DIR, circularSmooth(), __dirname, ensureSuzukaBridgeClearance(), extractElevationForControlPoints(), fetchCached(), main() (+6 more)

### Community 130 - "power_box_01"
Cohesion: 0.40
Nodes (5): power_box_01, draco, format, path, sizeBytes

### Community 131 - "modular_chainlink_fence"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, modular_chainlink_fence

### Community 132 - "sponsor_bridge"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, sponsor_bridge

### Community 133 - "realRacelines.js"
Cohesion: 0.50
Nodes (4): _decodedCache, decodeInt16Scaled(), getRealRacelineData(), REAL_RACELINES_ENCODED

### Community 134 - "PhysicsDiagnostics.js"
Cohesion: 0.31
Nodes (16): Fase A: Audit e calibrazione fisica di grip e bloccaggio (`CarPhysics.js`, `AeroAndTires.js`, `constants.js`, `PhysicsDiagnostics.js`), Fase B: Calibrazione visibilità del fumo da bloccaggio (`WeatherAndTireFx.js`), Fase C: Audit e calibrazione visuali per tutte le 11 scuderie (`CarModel3D.js`, `DriverModel3D.js`, `CameraController.js`), Fase D: Verifica finale, stepCarPhysics(), computeCarTelemetrySnapshot(), makeRealTrackSurfaceForGrass(), makeTestCar() (+8 more)

### Community 135 - "gp_chalice"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_chalice

### Community 136 - "AdaptiveQualityController"
Cohesion: 0.18
Nodes (8): 2. Motore Grafico WebGL2 stile LibreCorsa (60 FPS), 4 Preset Reali & Rimozione Takram/WebGPU/Erba 3D, [DELETE] Moduli rotti, inutili o troppo pesanti, [MODIFY] [GraphicsQualityConfig.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/GraphicsQualityConfig.js), [MODIFY] [package.json](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/package.json), [vite.config.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/vite.config.js), [index.html](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/index.html), [MODIFY] [SceneManager.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SceneManager.js), [MODIFY] [SoftSunShadow.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/rendering/SoftSunShadow.js), [MODIFY] [TrackProps3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackProps3D.js) & [TrackWater3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/TrackWater3D.js) & [PitArchitecture3D.js](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/src/tracks/PitArchitecture3D.js), AdaptiveQualityController

### Community 137 - "bld_chalet_alpine"
Cohesion: 0.33
Nodes (6): draco, format, path, sizeBytes, bld_chalet_alpine, buildings

### Community 138 - "gp_modern"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_modern

### Community 139 - "bld_historic_euro"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_historic_euro

### Community 140 - "gp_monaco"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, gp_monaco

### Community 141 - "bld_modern_tower_a"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_modern_tower_a

### Community 142 - "import-rodin-glbs.mjs"
Cohesion: 0.21
Nodes (10): ASSETS_ROOT, countTriangles(), DEFAULT_IMPORT_DIR, __dirname, __filename, getInputDir(), printList(), PROJECT_ROOT (+2 more)

### Community 143 - "bld_vegas_resort"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_vegas_resort

### Community 144 - "paddock_hospitality"
Cohesion: 0.40
Nodes (5): paddock_hospitality, draco, format, path, sizeBytes

### Community 145 - "prepare_rodin_asset.py"
Cohesion: 0.33
Nodes (6): _configure_emissive_windows(), _count_tris(), main(), _parse_cli_args(), prepare_rodin_objects(), _world_bbox()

### Community 146 - "export-track-structures.mjs"
Cohesion: 0.12
Nodes (16): BLENDER_SCRIPT, __dirname, main(), OUT_GLB, PROJECT_ROOT, RAW_GLB, BLENDER_SCRIPT, __dirname (+8 more)

### Community 147 - "fir_tree_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fir_tree_01

### Community 148 - "grandstand_bay"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_bay

### Community 149 - "grandstand_street"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_street

### Community 150 - "grass_medium_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grass_medium_01

### Community 151 - "island_tree_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, island_tree_01

### Community 152 - "marshal_post"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, marshal_post

### Community 153 - "mediterranean_cypress"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, mediterranean_cypress

### Community 154 - "namaqualand_boulder_02"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, namaqualand_boulder_02

### Community 155 - "palm_tree_lod1"
Cohesion: 0.40
Nodes (5): palm_tree_lod1, draco, format, path, sizeBytes

### Community 156 - "pine_tree_01"
Cohesion: 0.40
Nodes (5): pine_tree_01, draco, format, path, sizeBytes

### Community 157 - "pine_tree_lod1"
Cohesion: 0.40
Nodes (5): pine_tree_lod1, draco, format, path, sizeBytes

### Community 158 - "rock_moss_set_01"
Cohesion: 0.40
Nodes (5): rock_moss_set_01, draco, format, path, sizeBytes

### Community 159 - "tree_small_02"
Cohesion: 0.40
Nodes (5): tree_small_02, draco, format, path, sizeBytes

### Community 160 - "street_lamp_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, street_lamp_01

### Community 161 - "tecpro_barrier"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, tecpro_barrier

### Community 162 - "tire_barrier"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, tire_barrier

### Community 163 - "tv_camera_tower"
Cohesion: 0.40
Nodes (5): tv_camera_tower, draco, format, path, sizeBytes

### Community 164 - "yacht_luxury"
Cohesion: 0.40
Nodes (5): yacht_luxury, draco, format, path, sizeBytes

### Community 165 - "WeatherAndTireFx.js"
Cohesion: 0.27
Nodes (5): createSoftPuffTexture(), mulberry32(), WEATHER_FX_CONFIG, wrapPositive(), wrapSigned()

### Community 166 - "bld_media_center"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_media_center

### Community 167 - "PitArchitecture3D.js"
Cohesion: 0.36
Nodes (11): applySurfaceDetail(), buildPitArchitecture3D(), configureTex(), createCatchFenceAlphaTexture(), createContinuousQuadStrip(), createFiaSpeedSignTexture(), createTeamSignboardTexture(), createTelemetryConsoleTexture() (+3 more)

### Community 168 - "generate_f1_2026_tracks.mjs"
Cohesion: 0.36
Nodes (7): CALENDAR_2026_SPECS, convertGeoJsonToControlPoints(), __dirname, formatIndexModule(), formatTrackModule(), main(), OUT_DIR

### Community 169 - "prompt-modifiche-random.md"
Cohesion: 0.29
Nodes (6): 1. Rimozione Sistema Soldi, Upgrade e Pulizia UI, 2. Gestione Carriera (Avvio, Blocco Scuderia, Reset e Storico), 3. Sezione Trofei e Premi Reali (Qualifiche + Gare), 4. Schermata Selezione Team (`TEAM SELECT`), 5. Schermata Selezione Pista (`TRACK SELECT`), Deliverable Richiesti (Step 0)

### Community 170 - "SoftSunShadow.js"
Cohesion: 0.22
Nodes (9): applySunShadowQuality(), createSunLight(), f4(), installSoftSunShadows(), PCF_SHADOW_RADIUS, SOFT_SHADOW_CONFIG, SOFT_SHADOW_RADIUS, SOFT_SHADOW_RADIUS_GATE (+1 more)

### Community 171 - "alpine"
Cohesion: 0.53
Nodes (6): draco, path, sizeBytes, source, alpine, alpine

### Community 172 - "asphalt_track"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, asphalt_track

### Community 173 - "fir_tree_lod1"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fir_tree_lod1

### Community 174 - "security_camera_01"
Cohesion: 0.40
Nodes (5): security_camera_01, draco, format, path, sizeBytes

### Community 175 - "Crediti e Licenze Asset 3D"
Cohesion: 0.13
Nodes (11): 1. Texture PBR 2K — Poly Haven & AmbientCG (CC0 Public Domain), 2. HDRI Sky & Environment Reflections — Poly Haven (CC0 Public Domain), 3. Modelli 3D Natura, Pista & Officina — Poly Haven (CC0 Public Domain), 4. Monoposto, Piloti e Garage F1 — Sketchfab (CC-BY / CC-BY-NC-SA), 5. Landmark Iconici Hyper3D Rodin, Crediti e Licenze Asset 3D, Decisioni Confermate, Flusso Stati Carriera (`v3`) (+3 more)

### Community 178 - "MenuManager.js"
Cohesion: 0.08
Nodes (49): getAccountScopedKey(), getScopedStorageKey(), DIFFICULTY_LEVELS, getDifficultyConfig(), loadSavedHudLayout(), BOT_AI_MAX_LEVEL, BOT_AI_MIN_LEVEL, clamp() (+41 more)

### Community 180 - "1. Stabilità Core, Zero Freeze e Affidabilità Input"
Cohesion: 0.06
Nodes (28): 1. Stabilità Core, Zero Freeze e Affidabilità Input, 3. Asfalto Fotorealistico Multi-Scala (Stile LibreCorsa), 5. Ripristino Settore 2, Quote Y, Record S2, Cronometraggio, Qualifiche & HUD, Architettura Target (Rendering & Loop), Automated Tests (`scripts/run-tests.mjs` + `npm.cmd run build`), Goal Description, Manual Verification (Utente), [MODIFY] [apply-openf1-elevation.mjs](file:///c:/Users/utente/Desktop/APP/GIOCO%20F1/scripts/apply-openf1-elevation.mjs) & 23 file in `src/tracks/calendar2026/*.js` (+20 more)

### Community 181 - ".applySnapshot"
Cohesion: 0.47
Nodes (4): cloneCarForSnapshot(), cloneCarTiming(), cloneQualifyingState(), cloneSessionTiming()

### Community 182 - "bld_riviera_a"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_riviera_a

### Community 183 - "bld_skyline_campus"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_skyline_campus

### Community 184 - "footbridge_arch"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, footbridge_arch

### Community 185 - "bld_paddock_club"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_paddock_club

### Community 186 - "steel_frame_shelves_01"
Cohesion: 0.40
Nodes (5): steel_frame_shelves_01, draco, format, path, sizeBytes

### Community 187 - "pirelli_pole"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, pirelli_pole

## Knowledge Gaps
- **5 isolated node(s):** `graphify explain`, `graphify path`, `graphify section`, `graphify-out/GRAPH_REPORT.md`, `graphify-out/wiki/index.md`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 932 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **18 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Cartella `src/`` connect `f` to `MenuManager`, `TrackBuilder.js`, `WorldState`, `RoomManager`, `HudOverlay`, `TrackSurface.js`, `TimingSystem.js`, `1. Stabilità Core, Zero Freeze e Affidabilità Input`, `.applySnapshot`, `initGame`, `AssetManager3D`, `GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)`, `queryTrackSurface`, `TrackMapHud`, `WeatherAndTireFx`, `SceneManager`?**
  _High betweenness centrality (0.180) - this node is a cross-community bridge._
- **Are the 178 inferred relationships involving `ha()` (e.g. with `ac()` and `Ad()`) actually correct?**
  _`ha()` has 178 INFERRED edges - model-reasoned connections that need verification._
- **What connects `graphify explain`, `graphify path`, `graphify section` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Prompt per Antigravity — Gioco di F1 realistico (web app 3D)` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `Yh()` connect `f` to `Ka`, `draco_wasm_wrapper.js`, `ma`, `ha`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ja()` (e.g. with `ha()` and `e()`) actually correct?**
  _`ja()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `NightLightingConfig.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11822660098522167 - nodes in this community are weakly interconnected._