# Graph Report - GIOCO F1  (2026-12-11)

## Corpus Check
- 201 files · ~322,704 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 101 file(s) not represented in the graph (top: .glb 82, .hdr 11, (none) 2)
- WARNING: 101 of 462 files seen (22%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 2772 nodes · 7076 edges · 189 communities (155 shown, 34 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 634 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f4f133a9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Graphify Knowledge Graph Rules
- Prompt per Antigravity — Gioco di F1 realistico (web app 3D)
- SceneManager.js
- MenuManager
- CarModel3D.js
- index.js
- WorldState
- DriverModel3D.js
- HudOverlay
- test_track.js
- math
- ha
- DynamicRacingLine.js
- Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica
- CareerStorage.js
- draco_wasm_wrapper.js
- ma
- Ka
- TrophyMuseumScene3D
- draco_decoder.js
- c
- AssetManager3D
- RoomManager
- apply-openf1-elevation.mjs
- LoadingScreenManager.js
- createWasm
- ExceptionInfo
- fetch-real-environment.mjs
- GarageScene3D
- DynamicRacingLine.js
- Barrel_01
- fern_02
- finalize-nature-glbs.mjs
- PitLaneManager.js
- TrackBuilder.js
- stage1_build_glove_and_sleeve.py
- callRuntimeCallbacks
- 4. Workflow Operativo (tutto in un colpo)
- CameraController
- driver_f1
- queryTrackSurface
- verify-step5-drivers.mjs
- trophies
- initGame
- TrophyMuseumScene3D.js
- asset-catalog.mjs
- CameraController.js
- prompt-traiettorie.md
- hdri
- TimingSystem.js
- MenuManager.js
- textures
- bmesh
- export_glove_uv_masks.py
- Importazione Modelli Sketchfab (Drop-in Automatico)
- build_f1_trophies.py
- cars
- WeatherAndTireFx
- math
- WorldState.js
- .setTrack
- generate_f1_2026_tracks.mjs
- emscripten_realloc_buffer
- intArrayFromString
- build_imposing_grandstands.py
- models
- UiTheme.js
- PhysicsDiagnostics.js
- Proposed Changes (Step-by-Step)
- stage2_bake_pbr_textures.py
- build-custom-asphalt-pbr.mjs
- Richiesta Pianificazione — PIANO PRE STEP 4
- WorldState.js
- main
- CarLiveryAndNumbers.js
- TrackFloodlights
- PitStopAnimator3D.js
- export-simulator-assets.mjs
- TrophyMuseumScene3D
- bld_modern_tower_b
- export-track-structures.mjs
- HudOverlay.js
- verify-step4-cars.mjs
- GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)
- palm_tree
- cadillac
- TrackSurface.js
- package.json
- helmet_base
- PitStopAnimator3D.js
- clamp
- Crediti e Licenze Asset 3D
- keybindings.js
- mountRiggedGloveFromTemplate
- Catalogo Verificato degli Asset 3D Trovati
- TrackRecordsStorage.js
- HudOverlay.js
- audi
- .render
- haas
- mclaren
- mercedes
- racing_bulls
- red_bull
- williams
- TrackLandmarks3D.js
- prompt-modifiche-random.md
- fetch-real-elevation.mjs
- export-all-11-wheels.mjs
- ProceduralAudioEngine
- build-team-glove-liveries.mjs
- ModalManager
- .constructor
- nature
- grandstand_bay
- prompt-correzione-piste.md
- .render
- ferrari
- grandstand_main
- SceneManager
- grandstand_open
- SkyPresets.js
- GraphicsDebugPane.js
- AeroAndTires.js
- ._updateLeftDeltaPanel
- modular_chainlink_fence
- sponsor_bridge
- realRacelines.js
- prompt-correzione-mani.md
- TrackMapHud
- PitLaneMapHud
- bld_chalet_alpine
- scripts
- bld_historic_euro
- prompt-modifiche-finali.md
- bld_modern_tower_a
- bld_riviera_b
- bld_vegas_resort
- paddock_hospitality
- Drill_01
- verify-step3-props.mjs
- fir_tree_01
- fir_tree_lod1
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
- alpine
- bld_media_center
- bld_paddock_club
- c
- austin.js
- austria.js
- baku.js
- barcelona.js
- hungaroring.js
- interlagos.js
- jeddah.js
- madrid.js
- melbourne.js
- monza.js
- qatar.js
- singapore.js
- zandvoort.js
- bld_riviera_a
- bld_skyline_campus
- footbridge_arch
- metal_tool_chest
- power_box_01
- asphalt_track
- GameLoop

## God Nodes (most connected - your core abstractions)
1. `ha()` - 234 edges
2. `ja()` - 144 edges
3. `initGame()` - 118 edges
4. `Ka()` - 94 edges
5. `v()` - 79 edges
6. `Na()` - 61 edges
7. `SceneManager` - 59 edges
8. `MenuManager` - 57 edges
9. `HudOverlay` - 56 edges
10. `c()` - 50 edges

## Surprising Connections (you probably didn't know these)
- `6. Regole d'Oro & Vincoli per Claude / Agenti` --references--> `AssetManager3D`  [INFERRED]
  README.md → src/rendering/AssetManager3D.js
- `2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`)` --references--> `mountRiggedGloveFromTemplate()`  [INFERRED]
  PROMPT/prompt-correzione-mani-2.md → src/cars/DriverModel3D.js
- `Cartella `src/`` --references--> `InputManager`  [INFERRED]
  README.md → src/input/InputManager.js
- `Cartella `src/`` --references--> `initGame()`  [INFERRED]
  README.md → src/main.js
- `Cartella `src/`` --references--> `SceneManager`  [INFERRED]
  README.md → src/rendering/SceneManager.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Graphify Query CLI Commands** — claude_graphify_query, claude_graphify_path, claude_graphify_explain, claude_graphify_section [EXTRACTED 1.00]

## Communities (189 total, 34 thin omitted)

### Community 0 - "Graphify Knowledge Graph Rules"
Cohesion: 0.24
Nodes (10): graphify-out/graph.json, graphify-out/GRAPH_REPORT.md, Graphify Knowledge Graph Rules, graphify explain, graphify-out/, graphify path, graphify query, graphify section (+2 more)

### Community 1 - "Prompt per Antigravity — Gioco di F1 realistico (web app 3D)"
Cohesion: 0.13
Nodes (14): 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Scelte tecniche già decise, 4.1 Modalità di gioco, 4.2 Weekend di gara (carriera e multigiocatore), 4.3 Tempi e micro settori, 4.4 Vetture, piste e piloti, 4.5 Fisica realistica (+6 more)

### Community 2 - "SceneManager.js"
Cohesion: 0.13
Nodes (18): three, AUTO_QUALITY_FALLBACK, DEFAULT_NIGHT_QUALITY, FLOODLIGHT_PARAMS, getLowerNightQuality(), getNightCircuitProfile(), NIGHT_CIRCUIT_PROFILES, NIGHT_QUALITY_LEVELS (+10 more)

### Community 3 - "MenuManager"
Cohesion: 0.12
Nodes (4): getNightQualityConfig(), getTrackById(), MenuManager, renderKeyHints()

### Community 4 - "CarModel3D.js"
Cohesion: 0.06
Nodes (54): extractConformalNumberGeometries(), AI_DISTANT_HIDE_MATERIALS, AI_SKIP_BODY_MATERIALS, buildTemplateFromGltfScene(), calibrateCarPbrMaterial(), CAR_LOD1_PROMISES, CAR_LOD1_REGISTRY, CAR_TEMPLATE_PROMISES (+46 more)

### Community 5 - "index.js"
Cohesion: 0.12
Nodes (12): ABU_DHABI_TRACK_DATA, BAHRAIN_TRACK_DATA, DEFAULT_TRACK_ID, LAS_VEGAS_TRACK_DATA, MEXICO_TRACK_DATA, MIAMI_TRACK_DATA, MONACO_TRACK_DATA, MONTREAL_TRACK_DATA (+4 more)

### Community 6 - "WorldState"
Cohesion: 0.13
Nodes (9): runAllTests(), physicsSettingsFromLegacyDifficulty(), WorldState, getQualifyingStageDuration(), createInitialRaceState(), getEffectiveTotalProgress(), updateRaceState(), createSessionTimingState() (+1 more)

### Community 7 - "DriverModel3D.js"
Cohesion: 0.04
Nodes (70): 1. Mesh Organica Continua di Guanti + Polsini + Avambracci (`src/cars/DriverModel3D.js`), _animDeltaEuler, _animDeltaHandQuat, _animDeltaParentQuat, _animOffsetVec, applyBoneHandDelta(), applyStaticClosedGripPose(), buildDriverBundleFromGltfScene() (+62 more)

### Community 10 - "math"
Cohesion: 0.10
Nodes (20): apply_finger_and_thumb_pose(), apply_twist_free_thumb_chain(), swing_bone_toward(), bake_team_steer_action(), solve_and_store(), build_armature_and_skin(), build_bone_basis(), compute_hand_rest_target_matrix() (+12 more)

### Community 11 - "ha"
Cohesion: 0.05
Nodes (75): ha(), Ae(), ag(), ah(), Be(), bg(), bh(), bi() (+67 more)

### Community 13 - "DynamicRacingLine.js"
Cohesion: 0.17
Nodes (29): alignClosedLoopToTarget(), BUNDLE_OUT_FILE, clamp(), __dirname, encodeFloatToInt16B64(), extractFromOpenF1(), extractFromTumftm(), fetchOpenF1SessionsPool() (+21 more)

### Community 14 - "Prompt per Antigravity — Gioco di F1: modifiche a interfaccia, animazioni e fisica"
Cohesion: 0.08
Nodes (23): 10. Vincoli importanti, 1. Ruolo e obiettivo, 2. Come lavoriamo (regole di processo), 3. Modifica 1 — Pop up al centro dello schermo, 4. Modifica 2 — Animazioni fluide, 5. Modifica 3 — Finestra tempi / delta / nomi più lunga in verticale, 6.1 Linguaggio visivo da riprodurre, 6.2 Schermate di riferimento (adattale alle mie modalità e funzioni già esistenti) (+15 more)

### Community 15 - "CareerStorage.js"
Cohesion: 0.12
Nodes (40): CAREER_SCHEMA_VERSION, CAREER_STORAGE_KEY, clampByte(), clampCareerRoundIndex(), clampPos(), clampUnit(), computeLifetimeStatsFromCompletedCareers(), createDefaultCareerState() (+32 more)

### Community 17 - "draco_wasm_wrapper.js"
Cohesion: 0.07
Nodes (22): A(), B(), C(), D(), E(), G(), H(), I() (+14 more)

### Community 18 - "ma"
Cohesion: 0.12
Nodes (49): Ab(), ac(), Bb(), bc(), Bf(), Cb(), de(), ei() (+41 more)

### Community 19 - "Ka"
Cohesion: 0.20
Nodes (47): $a(), Aa(), Ad(), ai(), Bd(), $c(), Cd(), Cf() (+39 more)

### Community 21 - "draco_decoder.js"
Cohesion: 0.08
Nodes (24): AttributeOctahedronTransform(), AttributeQuantizationTransform(), AttributeTransformData(), castObject(), Decoder(), DecoderBuffer(), destroy(), DracoFloat32Array() (+16 more)

### Community 22 - "c"
Cohesion: 0.14
Nodes (35): Ba(), Ca(), cc(), Db(), Eb(), Eg(), Gc(), ic() (+27 more)

### Community 24 - "RoomManager"
Cohesion: 0.32
Nodes (4): generateRoomCode(), getBrokerPeerId(), loadPeerClass(), normalizeRoomCode()

### Community 25 - "apply-openf1-elevation.mjs"
Cohesion: 0.20
Nodes (14): align2DLocalToOpenF1(), CACHE_DIR, circularSmooth(), __dirname, ensureSuzukaBridgeClearance(), extractElevationForControlPoints(), fetchCached(), main() (+6 more)

### Community 26 - "LoadingScreenManager.js"
Cohesion: 0.15
Nodes (13): _inflightPromises, loadRealRacelineData(), _racelineCache, toFloat32OrNull(), assetManager3D, getSkyPresetById(), getTrackBiomeConfig(), buildTrackWater3D() (+5 more)

### Community 27 - "createWasm"
Cohesion: 0.16
Nodes (17): abort(), _abort(), addOnInit(), addRunDependency(), assert(), createWasm(), instantiateArrayBuffer(), instantiateAsync() (+9 more)

### Community 29 - "fetch-real-environment.mjs"
Cohesion: 0.13
Nodes (25): buildAlignedDemGrid(), buildCuratedWaterPolygons(), CACHE_ELEV_DIR, CACHE_GEO_DIR, CACHE_OSM_DIR, CACHE_OSM_V4_DIR, computeOrientedBox(), __dirname (+17 more)

### Community 30 - "GarageScene3D"
Cohesion: 0.09
Nodes (12): createDarkStudioFloorTexture(), createLowPolyWallMesh(), GarageScene3D, _GS_BASE_LOOK, _GS_BASE_POS, _GS_FWD, _GS_RIGHT, _GS_TARGET_LOOK (+4 more)

### Community 31 - "DynamicRacingLine.js"
Cohesion: 0.14
Nodes (9): sampleRacingLineAtArcDistance(), buildCornerWeights(), buildSmoothedCurvature(), clamp(), computePlayerCurveCaps(), DynamicRacingLine, interpolateTrackElevation(), samplePeriodicArray() (+1 more)

### Community 32 - "Barrel_01"
Cohesion: 0.33
Nodes (6): draco, format, path, sizeBytes, track, Barrel_01

### Community 33 - "fern_02"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fern_02

### Community 34 - "finalize-nature-glbs.mjs"
Cohesion: 0.15
Nodes (20): AMBIENTCG_TEXTURES, findExistingFile(), inspectGlbJsonChunk(), inspectGltfMetadata(), POLYHAVEN_HDRIS, POLYHAVEN_MODELS, POLYHAVEN_TEXTURES, rebuildManifestAndCredits() (+12 more)

### Community 35 - "PitLaneManager.js"
Cohesion: 0.07
Nodes (56): BRAKE_CHECK_DISTANCES, _candLanes, computeBotInput(), deterministicHash01(), _exitTrackQueryScratch, _nearbyDelta, _nearbyLat, _nearbySpeed (+48 more)

### Community 36 - "TrackBuilder.js"
Cohesion: 0.14
Nodes (31): addDistantHorizonHills(), applySlopeRockTerrainShader(), blendDemGridIntoTerrainGrid(), build3DKerbGeometry(), buildBarrierGeometry(), buildBridgeDeckGeometry(), buildContinuousCatchFenceMesh(), buildInitialTerrainGrid() (+23 more)

### Community 37 - "stage1_build_glove_and_sleeve.py"
Cohesion: 0.18
Nodes (13): apply_subtle_wrist_regularization(), arm_center_at(), bisect_keep_side(), decimate_clean(), duplicate_mesh_obj(), main(), render_stage1_previews(), sculpt_glove_highpoly() (+5 more)

### Community 38 - "callRuntimeCallbacks"
Cohesion: 0.32
Nodes (8): addOnPostRun(), addOnPreRun(), callRuntimeCallbacks(), initRuntime(), postRun(), preRun(), run(), doRun()

### Community 39 - "4. Workflow Operativo (tutto in un colpo)"
Cohesion: 0.14
Nodes (13): 1. Ruolo & Obiettivo, 2. Problemi attuali da risolvere, 3. Vincoli & Regole Critiche (tassativi), 4. Workflow Operativo (tutto in un colpo), 5. Formato di Output, 6. Criteri di accettazione, A. Cupola celeste notturna procedurale (stelle, Luna, Via Lattea), B. Alone luminoso all'orizzonte (light pollution) (+5 more)

### Community 41 - "driver_f1"
Cohesion: 0.18
Nodes (11): draco, path, sizeBytes, source, drivers, driver_f1, f1_racing_gloves, draco (+3 more)

### Community 42 - "queryTrackSurface"
Cohesion: 0.13
Nodes (28): ENVIRONMENT_CACHE, getCachedRealEnvironmentData(), IN_FLIGHT, loadRealEnvironmentData(), BRAKING_BOARD_DISTANCES, BRAKING_BOARD_TEXTURE_CACHE, buildBrakingBoardsGroup(), buildChunkedInstancedFromParts() (+20 more)

### Community 43 - "verify-step5-drivers.mjs"
Cohesion: 0.16
Nodes (17): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, computeVisualSteeringWheelAngle() (+9 more)

### Community 44 - "trophies"
Cohesion: 0.05
Nodes (41): draco, format, path, sizeBytes, draco, format, path, sizeBytes (+33 more)

### Community 45 - "initGame"
Cohesion: 0.10
Nodes (3): InputManager, initGame(), RoomManager

### Community 46 - "TrophyMuseumScene3D.js"
Cohesion: 0.22
Nodes (13): ALL_TROPHY_IDS, createMuseumStoneFloorTexture(), drawGpSlotPlaque(), drawPedestalPlaque(), drawRoundedRect(), drawWallBannerTexture(), fitText(), formatCareerWinHeadline() (+5 more)

### Community 47 - "asset-catalog.mjs"
Cohesion: 0.17
Nodes (13): SKETCHFAB_BY_FILENAME, ALL_CARS, ASSETS_ROOT, countDocumentTriangles(), CRITICAL_FERRARI_MATERIALS, __dirname, __filename, FORCE (+5 more)

### Community 48 - "CameraController.js"
Cohesion: 0.24
Nodes (9): DEFAULT_CAMERA_ANCHORS, CAMERA_MODES, CAMERA_FEEL_CONFIG, CAMERA_STORAGE_KEY, DEFAULT_CAMERA_MODE_ID, loadDefaultCameraMode(), MAX_ONBOARD_HORIZON_PITCH_RAD, normalizeCameraModeId() (+1 more)

### Community 49 - "prompt-traiettorie.md"
Cohesion: 0.40
Nodes (4): 1. Base Dati: Estrazione e Mappatura delle Traiettorie Ideali Reali, 2. IA dei Bot: Traiettoria Ideale + Consapevolezza Spaziale + Personalità (Sempre Attiva), 3. Traiettoria Dinamica Visiva per il Giocatore (`DynamicRacingLine.js`) — Disattivabile nelle Impostazioni, Verifica Finale

### Community 50 - "hdri"
Cohesion: 0.15
Nodes (13): hdri, clear_day, cloudy_sunset, dry, heavy_rain, night, night_clear, overcast (+5 more)

### Community 51 - "TimingSystem.js"
Cohesion: 0.20
Nodes (16): buildSplitTimes(), clamp(), computeBaselineSectors(), createCarTimingState(), evaluateFiaTrackLimits(), finalizeSector(), getInterpolatedReferenceTime(), getSectorIndex() (+8 more)

### Community 52 - "MenuManager.js"
Cohesion: 0.10
Nodes (31): CAREER_RACE_LAPS, CAREER_WEEKEND_PRESET_LIST, CAREER_WEEKEND_PRESETS, DEFAULT_CAREER_PRESET_ID, F1_2026_DRIVERS, F1_2026_TEAMS, RACE_TOTAL_LAPS, BOT_AI_MAX_LEVEL (+23 more)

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

### Community 59 - "WeatherAndTireFx"
Cohesion: 0.16
Nodes (9): B. `PIANO SUB-STEP 2` (Realismo Visivo Monoposto, Particelle & Cieli HDRI — 100% Estetico), resolveLockedFrontWheels(), clamp(), createSoftPuffTexture(), mulberry32(), WEATHER_FX_CONFIG, WeatherAndTireFx, wrapPositive() (+1 more)

### Community 60 - "math"
Cohesion: 0.13
Nodes (20): apply_all_transforms(), build_crossed_cards_mesh(), clear_scene(), decimate_object_to_tris(), extract_submesh_numpy(), get_world_bbox(), log(), main() (+12 more)

### Community 61 - "WorldState.js"
Cohesion: 0.11
Nodes (21): DEFAULT_DRIVER_PROFILE, F1_2026_DRIVER_PROFILES, getDriverProfile(), COLLISION_CONFIG, cloneCarForSnapshot(), cloneCarTiming(), cloneQualifyingState(), cloneSessionTiming() (+13 more)

### Community 62 - ".setTrack"
Cohesion: 0.33
Nodes (4): clamp(), createChevronTexture(), PitGuideOverlay3D, smoothstep01()

### Community 63 - "generate_f1_2026_tracks.mjs"
Cohesion: 0.36
Nodes (7): CALENDAR_2026_SPECS, convertGeoJsonToControlPoints(), __dirname, formatIndexModule(), formatTrackModule(), main(), OUT_DIR

### Community 64 - "emscripten_realloc_buffer"
Cohesion: 0.50
Nodes (4): emscripten_realloc_buffer(), _emscripten_resize_heap(), getHeapMax(), updateMemoryViews()

### Community 65 - "intArrayFromString"
Cohesion: 0.50
Nodes (4): ensureString(), intArrayFromString(), lengthBytesUTF8(), stringToUTF8Array()

### Community 66 - "build_imposing_grandstands.py"
Cohesion: 0.44
Nodes (10): add_box(), add_uv_panel(), build_grandstand_main(), build_grandstand_open(), build_grandstand_street(), build_sponsor_bridge(), build_tiered_crowd_slope(), finalize_and_export() (+2 more)

### Community 67 - "models"
Cohesion: 0.17
Nodes (12): security_camera_01, steel_frame_shelves_01, models, garage, draco, format, path, sizeBytes (+4 more)

### Community 68 - "UiTheme.js"
Cohesion: 0.19
Nodes (13): clampByte(), DEFAULT_KEY_HINTS, escapeAttr(), generateLowPolyBackgroundSvg(), hash2D(), mixRgb(), parseHexRgb(), resolveHintRole() (+5 more)

### Community 69 - "PhysicsDiagnostics.js"
Cohesion: 0.24
Nodes (19): Fase A: Audit e calibrazione fisica di grip e bloccaggio (`CarPhysics.js`, `AeroAndTires.js`, `constants.js`, `PhysicsDiagnostics.js`), Fase B: Calibrazione visibilità del fumo da bloccaggio (`WeatherAndTireFx.js`), Fase C: Audit e calibrazione visuali per tutte le 11 scuderie (`CarModel3D.js`, `DriverModel3D.js`, `CameraController.js`), Fase D: Verifica finale, DEFAULT_DIFFICULTY_ID, DIFFICULTY_LEVELS, getDifficultyConfig(), stepCarPhysics() (+11 more)

### Community 71 - "Proposed Changes (Step-by-Step)"
Cohesion: 0.15
Nodes (13): [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/SceneManager.js`, `src/rendering/GarageScene3D.js` & `src/ui/MenuManager.js`, [MODIFY] `src/rendering/GarageScene3D.js`, [MODIFY] `src/tracks/TrackBuilder.js`, `src/rendering/PitStopAnimator3D.js`, `scripts/import-and-optimize-glbs.mjs` & `public/assets/3d/manifest.json`, [NEW] `src/cars/CarLiveryAndNumbers.js`, [NEW] `src/cars/DriverModel3D.js` & [MODIFY] `src/cars/CarModel3D.js`, `src/rendering/GarageScene3D.js`, `src/rendering/AssetManager3D.js`, Proposed Changes (Step-by-Step), Step 1 — Infrastruttura Asset 3D, Loader Draco/HDRI e Download Automatico CC0 *(COMPLETATO)*, Step 2 — Pista Realistica PBR 2K + Cielo & Riflessi HDRI (24 Circuiti) *(COMPLETATO)* (+5 more)

### Community 72 - "stage2_bake_pbr_textures.py"
Cohesion: 0.13
Nodes (13): assign_gltf_pbr_material(), bake_pass(), build_glove_bake_shader(), build_knit_lattice_nodes(), build_sleeve_bake_shader(), main(), mix_float(), mix_rgba() (+5 more)

### Community 73 - "build-custom-asphalt-pbr.mjs"
Cohesion: 0.31
Nodes (9): clamp(), main(), mulberry32(), OUT_DIR, ROOT, sampleTransform(), SOURCE_PATH, synthesizeToroidalLayer() (+1 more)

### Community 75 - "Richiesta Pianificazione — PIANO PRE STEP 4"
Cohesion: 0.22
Nodes (8): 1. Pit Lane, Box Scuderie e Aggiornamento Piano 3D, 2. Interfaccia (HUD), Minimappe e Transizioni, 3. Nuovo Flusso Qualifiche (Q1 → Q2 → Q3 → Griglia di Gara), 4. Miglioramento Bot e Valutazione IA, 5. Fisica: Degrado Gomme, Pit Stop e Sezione Impostazioni "FISICA", 6. Modalità Carriera Predefinita (Calendario Fisso + 3 Preset), Deliverable Richiesti, Richiesta Pianificazione — PIANO PRE STEP 4

### Community 76 - "WorldState.js"
Cohesion: 0.17
Nodes (16): buildQualifyingStandings(), canSkipQualifying(), computeSimulatedQualifyingLap(), createInitialQualifyingState(), _driverByIdMap, finalizeQualifyingStage(), hashDriverStage(), isCarParkedInBox() (+8 more)

### Community 77 - "main"
Cohesion: 0.23
Nodes (16): ASSETS_ROOT, createGltfNodeIO(), __dirname, downloadAmbientCgTexture(), downloadPolyHavenHdri(), downloadPolyHavenModel(), downloadPolyHavenTexture(), downloadToFile() (+8 more)

### Community 78 - "CarLiveryAndNumbers.js"
Cohesion: 0.17
Nodes (26): createDriverNumberDecalsAssembly(), FERRARI_ATLAS_TEX_CACHE, FERRARI_NUMBER_MATERIALS, FERRARI_SPONSOR_MATERIALS, getCachedDriverDecalMaterial(), getDriverNumberDecalTexture(), getFerrariNumbersAtlasTexture(), getRelativeLuminance() (+18 more)

### Community 79 - "TrackFloodlights"
Cohesion: 0.22
Nodes (3): computeFloodlightTowers(), createLightPoolTexture(), TrackFloodlights

### Community 81 - "export-simulator-assets.mjs"
Cohesion: 0.20
Nodes (13): BLENDER_SCRIPT, __dirname, generateAllTextures(), generateFacadeTexture(), generateMaterialTile(), main(), mulberry32(), OUT_BLD_DIR (+5 more)

### Community 84 - "bld_modern_tower_b"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_modern_tower_b

### Community 85 - "export-track-structures.mjs"
Cohesion: 0.24
Nodes (10): BLENDER_SCRIPT, __dirname, generateCrowdTexture(), generateSvgPng(), main(), mulberry32(), OUT_TRACK_DIR, ROOT (+2 more)

### Community 86 - "HudOverlay.js"
Cohesion: 0.11
Nodes (24): ADVANCED_PHYSICS_CONFIG, CAR_PHYSICS_CONFIG, FIXED_DT, LOCAL_PLAYER_ID, MAX_ACCUMULATED_TIME, SIMULATION_TICK_RATE, SURFACE_PHYSICS, TIMING_CONFIG (+16 more)

### Community 87 - "verify-step4-cars.mjs"
Cohesion: 0.20
Nodes (13): assert(), createDracoIO(), __dirname, __filename, loadGlbAsThreeGroup(), main(), PROJECT_ROOT, TEAM_LIVERY_PROFILES (+5 more)

### Community 88 - "GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)"
Cohesion: 0.17
Nodes (12): 1. Stack Tecnico & Comandi Rapidi, 2. Architettura a Layer, 3. Struttura Completa del Progetto, 4. Contenuti & Gameplay, 5. Stato Attuale dei Lavori (Roadmap), 6. Regole d'Oro & Vincoli per Claude / Agenti, A. `PIANO A` *(ex `PIANO GRAFICA 3D`)* — Upgrade Asset 3D Ad Alta Risoluzione (dettaglio completo in [docs/PIANO_A.md](docs/PIANO_A.md)), C. `PIANO PRE STEP 4` (Pit Lane, Qualifiche dai Box, Bot Avanzati, Fisica Modulare & Carriera Fissa) (+4 more)

### Community 89 - "palm_tree"
Cohesion: 0.33
Nodes (6): optional, palm_tree, draco, format, path, sizeBytes

### Community 90 - "cadillac"
Cohesion: 0.53
Nodes (6): draco, path, sizeBytes, source, cadillac, cadillac

### Community 91 - "TrackSurface.js"
Cohesion: 0.15
Nodes (21): COMPACT_STREET_SPEC, DEFAULT_PIT_LANE_SPEC, getPitLaneConfig(), PIT_LANE_CONFIG_BY_TRACK, WIDE_PERMANENT_SPEC, buildPitLaneData(), clamp(), queryPitLaneInto() (+13 more)

### Community 92 - "package.json"
Cohesion: 0.08
Nodes (29): devDependencies, draco3dgltf@^1.5.9, @gltf-transform/core@^4.5.1, @gltf-transform/extensions@^4.5.1, @gltf-transform/functions@^4.5.1, meshoptimizer@^1.3.0, sharp@^0.35.5, vite@^6.0.0 (+21 more)

### Community 94 - "helmet_base"
Cohesion: 0.12
Nodes (16): draco, path, sizeBytes, source, helmets, helmet_base, norris, verstappen (+8 more)

### Community 95 - "PitStopAnimator3D.js"
Cohesion: 0.47
Nodes (5): TIRE_COMPOUNDS, CORNER_DEFS, createMechanicMesh(), createPitStopRig(), createSpareWheelMesh()

### Community 96 - "clamp"
Cohesion: 0.23
Nodes (11): createCockpitSteeringOverlay(), getCachedGlbSidewallMaterial(), getCachedGlbTreadMaterial(), getRecoloredSidewallTexture(), getTireTreadTexture(), getTireTreadTextureSet(), GLB_SIDEWALL_MATERIAL_CACHE, GLB_TREAD_MATERIAL_CACHE (+3 more)

### Community 97 - "Crediti e Licenze Asset 3D"
Cohesion: 0.14
Nodes (10): 1. Texture PBR 2K — Poly Haven & AmbientCG (CC0 Public Domain), 2. HDRI Sky & Environment Reflections — Poly Haven (CC0 Public Domain), 3. Modelli 3D Natura, Pista & Officina — Poly Haven (CC0 Public Domain), 4. Monoposto, Piloti e Garage F1 — Sketchfab (CC-BY / CC-BY-NC-SA), Crediti e Licenze Asset 3D, Decisioni Confermate, Flusso Stati Carriera (`v3`), Obiettivo (+2 more)

### Community 98 - "keybindings.js"
Cohesion: 0.18
Nodes (14): ACTION_IDS, DEFAULT_KEYBINDINGS, FORBIDDEN_CODES, isBindableKeyCode(), KEYBIND_ACTIONS, KEYBINDINGS_STORAGE_KEY, loadKeybindings(), normalizeKeybindings() (+6 more)

### Community 99 - "mountRiggedGloveFromTemplate"
Cohesion: 0.33
Nodes (5): 1. Correzione Cinematica IK, Postura F1 e Sterzata (`DriverModel3D.js` / `CarModel3D.js`), 2. Presa Chiusa delle Dita sul GLB e Polso Rigido (`DriverModel3D.js`), 3. Materiale Nomex Opaco sul Percorso GLB/Studio (`DriverModel3D.js`), 4. Micro-vibrazioni Dinamiche (Solo Verifica, Non Alterare), Verifica Finale

### Community 100 - "Catalogo Verificato degli Asset 3D Trovati"
Cohesion: 0.14
Nodes (14): A. Monoposto delle 11 Scuderie F1 2026, Architettura della Pipeline Asset 3D, Automated Tests, B. Corpi dei Piloti 3D (Seduti in Abitacolo) & Caschi Reali Sketchfab, C. Alberi, Erba e Natura Circostante (100% Download Automatico CC0), Catalogo Verificato degli Asset 3D Trovati, D. Pista Realistica & Strutture Bordo Pista (Download Automatico CC0), E. Garage F1 3D (`GARAGE & UPGRADE`) (+6 more)

### Community 101 - "TrackRecordsStorage.js"
Cohesion: 0.21
Nodes (18): buildEntry(), createEmptyTrackRecord(), evaluateLapRecord(), evaluateSectorRecord(), getLapFieldForMode(), getTheoreticalBestLap(), getTrackRecord(), loadAllTrackRecords() (+10 more)

### Community 102 - "HudOverlay.js"
Cohesion: 0.17
Nodes (17): formatAwardsSummary(), applyHudLayoutToBody(), cycleHudLayoutId(), DEFAULT_HUD_LAYOUT_ID, getHudLayoutConfig(), HUD_LAYOUT_STORAGE_KEY, HUD_LAYOUTS, LAYOUT_MAP (+9 more)

### Community 103 - "audi"
Cohesion: 0.53
Nodes (6): draco, path, sizeBytes, source, audi, audi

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

### Community 111 - "TrackLandmarks3D.js"
Cohesion: 0.23
Nodes (17): [NEW] `src/tracks/TrackProps3D.js`, `src/tracks/RealEnvironmentLoader.js`, `scripts/fetch-real-environment.mjs`, `scripts/export-grandstand-glb.mjs` & [MODIFY] `src/tracks/TrackBuilder.js`, 4. Cartelli Distanza Frenata a Bordo Pista (`200m`, `150m`, `100m`, `50m`) (`TrackProps3D.js` / `TrackBuilder.js`), isInsidePitFootprint(), buildOverpassPiersMesh(), buildFerrisWheel(), buildMonacoTunnel(), buildTower(), buildTrackLandmarks3D() (+9 more)

### Community 112 - "prompt-modifiche-random.md"
Cohesion: 0.29
Nodes (6): 1. Rimozione Sistema Soldi, Upgrade e Pulizia UI, 2. Gestione Carriera (Avvio, Blocco Scuderia, Reset e Storico), 3. Sezione Trofei e Premi Reali (Qualifiche + Gare), 4. Schermata Selezione Team (`TEAM SELECT`), 5. Schermata Selezione Pista (`TRACK SELECT`), Deliverable Richiesti (Step 0)

### Community 113 - "fetch-real-elevation.mjs"
Cohesion: 0.16
Nodes (12): CACHE_ELEV_DIR, CACHE_GEO_DIR, __dirname, fetchElevationsBatch(), fetchGeoJson(), main(), processTrack(), ROOT (+4 more)

### Community 114 - "export-all-11-wheels.mjs"
Cohesion: 0.27
Nodes (10): ALL_11_TEAMS, analyzeWheelGeometry(), createDracoIO(), __dirname, __filename, getOutDir(), loadGlbAsThreeGroup(), main() (+2 more)

### Community 116 - "build-team-glove-liveries.mjs"
Cohesion: 0.18
Nodes (16): blendLogoSublimated(), clamp(), crispBand(), __dirname, __filename, LOGOS_DIR, main(), MANIFEST_PATH (+8 more)

### Community 117 - "ModalManager"
Cohesion: 0.20
Nodes (4): isElement(), isHtmlBtn(), isHtmlEl(), ModalManager

### Community 118 - ".constructor"
Cohesion: 0.15
Nodes (9): getDynamicRacingLineModeConfig(), loadDynamicRacingLineMode(), normalizeDynamicRacingLineMode(), resolveStorage(), saveDynamicRacingLineMode(), loadSavedNightQuality(), loadSavedSkyPresetOption(), generateTeamEmblemSvg() (+1 more)

### Community 119 - "nature"
Cohesion: 0.33
Nodes (6): draco, format, path, sizeBytes, nature, deciduous_tree_lod1

### Community 120 - "grandstand_bay"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_bay

### Community 121 - "prompt-correzione-piste.md"
Cohesion: 0.40
Nodes (4): 1. Acquisizione Dati Reali (Tutte le Piste), 2. Audit Automatico su Tutte le 24 Piste (Approccio Delta), 3. Correzione Mirata dei Soli Tracciati Difettosi, 4. Verifica Finale

### Community 123 - "ferrari"
Cohesion: 0.53
Nodes (6): ferrari, ferrari, draco, path, sizeBytes, source

### Community 124 - "grandstand_main"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_main

### Community 126 - "grandstand_open"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, grandstand_open

### Community 127 - "SkyPresets.js"
Cohesion: 0.15
Nodes (12): DAY_TRACK_RANDOM_POOL, DEFAULT_SKY_PRESET_OPTION, getNextWeatherCyclePreset(), isNightCircuit(), NIGHT_CIRCUIT_IDS, NIGHT_TRACK_RANDOM_POOL, PURE_SKY_HDR_SUN_HEADING_RAD, PURE_SKY_HDR_SUN_U (+4 more)

### Community 128 - "GraphicsDebugPane.js"
Cohesion: 0.17
Nodes (11): dependencies, peerjs@^1.5.5, postprocessing@^6.39.6, three@^0.170.0, tweakpane@^4.0.5, peerjs, postprocessing, tweakpane (+3 more)

### Community 129 - "AeroAndTires.js"
Cohesion: 0.42
Nodes (11): clamp(), computePacejkaBrakeEfficiency(), computeWheelThermalGrip(), createInitialAeroTireState(), ensureAeroTireFields(), fitFreshTires(), getStaticWheelLoads(), getTireCompoundSpec() (+3 more)

### Community 130 - "._updateLeftDeltaPanel"
Cohesion: 0.25
Nodes (6): formatDeltaTime(), formatTimerMMSS(), getDeltaColorClass(), getLogoClassName(), resolveDriverCompound(), getTeamLogoUrl()

### Community 131 - "modular_chainlink_fence"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, modular_chainlink_fence

### Community 132 - "sponsor_bridge"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, sponsor_bridge

### Community 133 - "realRacelines.js"
Cohesion: 0.50
Nodes (4): _decodedCache, decodeInt16Scaled(), getRealRacelineData(), REAL_RACELINES_ENCODED

### Community 134 - "prompt-correzione-mani.md"
Cohesion: 0.50
Nodes (3): 2. Vera Cinematica Inversa (IK) Avambracci in Sterzata & Micro-Vibrazioni (`DriverModel3D.js` / `CarModel3D.js`), 3. Animazioni Naturali Dita su Pulsanti & Palette (Compatibili con gli Hook Esistenti), 4. Verifica Finale & Controllo Visivo

### Community 137 - "bld_chalet_alpine"
Cohesion: 0.33
Nodes (6): draco, format, path, sizeBytes, bld_chalet_alpine, buildings

### Community 138 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, assets:fetch-cc0, assets:import, build, dev, fetch-racelines, preview, test

### Community 139 - "bld_historic_euro"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_historic_euro

### Community 140 - "prompt-modifiche-finali.md"
Cohesion: 0.40
Nodes (4): 1. Calibrazione Colori Realistica, HDR & Bloom Selettivo (`SceneManager.js` / `SkyPresets.js` / `TrackBuilder.js`), 2. Nitidezza Pista da Lontano e Eliminazione Aliasing/Sfocatura (`TrackBuilder.js` / `AssetManager3D.js` / `SceneManager.js`), 3. Rimozione Corpo Pilota e Caschi Personalizzati + Mani Realistiche sul Volante (`DriverModel3D.js` / `CarModel3D.js` / `GarageScene3D.js` / `manifest.json`), Verifica Finale

### Community 141 - "bld_modern_tower_a"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_modern_tower_a

### Community 142 - "bld_riviera_b"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_riviera_b

### Community 143 - "bld_vegas_resort"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_vegas_resort

### Community 144 - "paddock_hospitality"
Cohesion: 0.40
Nodes (5): paddock_hospitality, draco, format, path, sizeBytes

### Community 145 - "Drill_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, Drill_01

### Community 146 - "verify-step3-props.mjs"
Cohesion: 0.25
Nodes (6): __dirname, ENV_DIR, BIOME_PRESETS, NIGHT_URBAN_OVERRIDES, TRACK_BIOME_MAP, evaluateGrassMeshHeightAt()

### Community 147 - "fir_tree_01"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fir_tree_01

### Community 148 - "fir_tree_lod1"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, fir_tree_lod1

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

### Community 165 - "alpine"
Cohesion: 0.53
Nodes (6): draco, path, sizeBytes, source, alpine, alpine

### Community 166 - "bld_media_center"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_media_center

### Community 167 - "bld_paddock_club"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_paddock_club

### Community 168 - "c"
Cohesion: 0.13
Nodes (24): c(), $b(), Cg(), Dd(), Df(), Dg(), gb(), Gh() (+16 more)

### Community 182 - "bld_riviera_a"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_riviera_a

### Community 183 - "bld_skyline_campus"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, bld_skyline_campus

### Community 184 - "footbridge_arch"
Cohesion: 0.40
Nodes (5): draco, format, path, sizeBytes, footbridge_arch

### Community 185 - "metal_tool_chest"
Cohesion: 0.40
Nodes (5): metal_tool_chest, draco, format, path, sizeBytes

### Community 186 - "power_box_01"
Cohesion: 0.40
Nodes (5): power_box_01, draco, format, path, sizeBytes

### Community 187 - "asphalt_track"
Cohesion: 0.50
Nodes (4): diff, nor_gl, rough, asphalt_track

## Knowledge Gaps
- **5 isolated node(s):** `graphify explain`, `graphify path`, `graphify section`, `graphify-out/GRAPH_REPORT.md`, `graphify-out/wiki/index.md`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 850 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **34 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Cartella `src/`` connect `draco_wasm_wrapper.js` to `MenuManager`, `WorldState`, `TrackMapHud`, `HudOverlay`, `initGame`, `TrackLandmarks3D.js`, `SceneManager`, `AssetManager3D`, `GIOCO F1 3D — Simulatore Formula 1 2026 (Contesto Completo per Claude & Sviluppatori)`, `WeatherAndTireFx`, `GameLoop`, `WorldState.js`?**
  _High betweenness centrality (0.198) - this node is a cross-community bridge._
- **Are the 178 inferred relationships involving `ha()` (e.g. with `ac()` and `Ad()`) actually correct?**
  _`ha()` has 178 INFERRED edges - model-reasoned connections that need verification._
- **What connects `graphify explain`, `graphify path`, `graphify section` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Prompt per Antigravity — Gioco di F1 realistico (web app 3D)` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `Yh()` connect `ma` to `Ka`, `draco_wasm_wrapper.js`, `ha`?**
  _High betweenness centrality (0.087) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ja()` (e.g. with `ha()` and `e()`) actually correct?**
  _`ja()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `SceneManager.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13118279569892474 - nodes in this community are weakly interconnected._