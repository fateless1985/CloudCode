# Roblox Map Building, Environmental Art & Blender Asset Pipeline

Master guide for designing and building **any** Roblox map, island, hub, lobby, or wilderness environment—combining **Roblox Studio native workflows** with **Blender / 3D asset workflows**, and mixing cleanly with other CloudCode skills (`stud-modeling-basics.md`, `roblox-weather-vfx.md`, `roblox-animation-vfx.md`, `studio3d-pro-modeling.md`, `roblox-luau-basics.md`) and `Cloud Vault` packs (`mapgen`, `studmodel`, `BetterVault`).

> **How to mix on any "Make a Map" request:** Never treat this as a single-style template (such as Fisch-only). First pick or blend the paradigm below, then combine it with `stud-modeling-basics.md` for architecture/props, `roblox-weather-vfx.md` for atmosphere/rain/snow/fog, `roblox-animation-vfx.md` for water splashes/ambient particles, and `cloud_vault_recommend` for matching references.

---

## 1. Choosing & Blending Map Paradigms

- **Stylized Modular Part / Mesh (Islands, Hubs, Lobbies, Adventure Maps):** Crisp faceted silhouettes, walkable jump-free slopes, rapid multi-biome recoloring, classic Roblox materials (`MaterialService.Use2022Materials = false`), and layered cliff slabs + grass caps.
- **Voxel Terrain Environmental Art (Valleys, Forests, Rivers, Natural Landscapes):** Organic landforms via `Part-to-Terrain` blockout + Terrain `Sculpt` / `Smooth` / `Paint`, soft material blending, automatic distance LOD, and meshed cliff/foliage dressing.
- **Hybrid (Best for Most Maps):** Use Voxel Terrain for broad macro landforms and water basins, and modular stylized meshes/parts for readable focal hubs, trails, docks, ruins, and cliff faces.

---

## 2. Hard Roblox Studio Engine Rules & Gotchas

- **1:1 Scale Anchor First:** Place an R15 character reference rig (~5.5 studs tall) before sculpting terrain or building paths so step heights, road widths, and doorways stay player-accurate. Audit continuously at **player eye level**, not only top-down.
- **Never Union Imported `MeshPart`s:** Unioning `MeshPart`s looks normal in Edit mode but corrupts collision and geometry at runtime. Keep modular ground/path meshes un-unioned with tiny `0.02–0.05` stud height offsets to avoid Z-fighting.
- **FBX > OBJ for Multi-Mesh Blender Packs:** Export multi-object Blender kits as `.fbx` (`.obj` collapses everything into a single `MeshPart`). Ungroup if needed, scale down immediately, rename cleanly, and set `Anchored = true`.
- **`Part-to-Terrain` Limits:** Works on `Part` and `WedgePart`; **fails on `UnionOperation` and `CornerWedgePart`** (replace corner wedges with angled regular wedges). Convert sized Parts for water instead of giant `Fill` calls to avoid crashes.
- **Water + Splash Particles Gotcha:** Roblox Voxel `Water` renders like `Glass` and culls particles behind wave crests—when placing rock/shoreline splash `ParticleEmitter`s, set `Terrain.WaterWaveSize = 0`.
- **Material & Rendering Discipline:**
  - Classic stylized look: `MaterialService.Use2022Materials = false` (rebalance part colors afterward since brightness shifts).
  - Custom PBR terrain: create a `MaterialVariant`, assign its `BaseMaterial` (e.g., `Dirt`), and bind it in `MaterialService`.

---

## 3. Roblox Studio Native Map-Building Workflow

### A. Blocking, Paths & Walkable Elevation
1. **Separate Form vs. Style References:** Define layout/geology separately from palette/mood. Group every layer cleanly into `Workspace` folders (`Terrain`, `Cliffs`, `Paths`, `Buildings`, `Foliage`, `Props`, `Lighting`).
2. **Greybox Gameplay & Focal Pads First:** Block out hubs, buildings, bridges, figure-eight/branching paths, and flat interactive zones before dressing so gameplay never gets choked by props.
3. **Stylized Modular Ground & Instant Grass Caps:**
   - Build ground/cliffs on `0.5`-stud height increments so players walk across tiers without jumping.
   - **2–3 Tonal Values per Surface (Never 1 Flat Color):** 2 shades of `Grass`, 2–3 shades of `Pebbles` for trails, 3 shades of `Slate` for stylized stone cliffs (`Slate` reads cleaner than `Granite`/`Rock` in stylized builds).
   - **Grass-Cap Trick:** Build all cliff slabs first → duplicate (`Ctrl+D`) → resize each piece individually inward by `0.5–1` stud (e.g., per-part resize) and lift `+0.5` stud → apply `Grass` material + green tint.
4. **Walkable Sloped Trails (Single-Axis Rotation Rule):**
   - Keep ramps at **20°–25°** (max ~30° steep; ease 15°–20° at ends).
   - Duplicate (`Ctrl+D`), translate in **Local Space** (`Ctrl+L`), and **rotate on ONLY ONE axis per segment** (pitch OR yaw—never compound rotations). Join seams cleanly (`ResizeAlign` Outer Touch / `GapFill`) and hide raw edges with flanking rocks and overlapping grass patches.
5. **Voxel Terrain Sculpting & Water:**
   - Block macro slopes with **2-tier wedge modules** (gentle lower slope + steep upper slope) before converting to Terrain.
   - Map materials to slope: flat tops = `Grass`, steep faces = `Rock`/`Glacier` mix, shallow banks = `Sand` (natural soft curve blending), damp darker grass along water rims.
   - Eliminate straight lines and flat planes: carve cliff insets, overhanging cliff lips, wavy shoreline sand, and curve rivers/canals around bends to close sightlines naturally.
   - Depress pond basins *inside* shoreline edges before adding Water; darken `Terrain.WaterColor` toward sky hue, lower `WaterTransparency`, and keep `Terrain.GrassLength` low near paths so spaces feel walkable.

### B. Big-to-Small Rock Layering & World Framing
- **Big-to-Small Rule:** Define cliff mass with **large, wide rocks first**—never spam small pebbles to build a cliff—then refine with medium and small accents.
- **4-Face Anti-Repetition:** Rotate a single rock mesh across its 4 distinct faces + vary scale (`Alt` proportional scale) so duplicated clusters never repeat identically. Protrude select rocks beyond the cliff face for depth; transition cliffs into flat ground with flatter, stubbier **offset** rocks.
- **Boundary Facades & Parallax:** Ring playable borders with steep cliff walls plus outer background hills/trees so players never see the empty void and feel natural parallax depth while moving.

### C. Strict Set-Dressing Order & Anti-Repetition
Follow this exact dressing order so large canopies never block ground placement:
1. **Large cliff/slope rock meshes** (budget mesh count for performance).
2. **Bushes, ferns, shoreline plants, and path-edge clusters:** Set `CanCollide = false`, keep clear of main walkways, cluster around rock bases and path corners (**corners are the highest-impact detail pockets**), and sink parts deep into terrain (even full trees can be sunk so their tips act as lush low shrubs). Avoid scripting wind-sway on dense small flora.
3. **Fill trees → Hero focal trees:** 3–4 archetypes suffice; enforce scale variation + **>=90° rotation** between adjacent copies; inspect trunk bases so none float; avoid overcrowded canopies that crush daylight.
4. **Functional props:** Place fences along cliff drops and path turns (occasional fallen segment, slight angle variance, **never mix incompatible fence styles in one continuous line**). Anchor lamp posts at logical night-visibility spots (intersections, porches, terraces) with a base rock/bush.

### D. Stylized Foliage Shading, Lighting & Fake-GI Tricks
- **Matte Flat-Illustration Foliage:** Paste a `SurfaceAppearance` onto imported leaf meshes (`AlphaMode = Transparency`, `MeshPart.DoubleSided = true`, tint via `SurfaceAppearance.Color`). To kill plastic sun glare, assign a solid **white** texture ID to `SurfaceAppearance.RoughnessMap` (max roughness). Swap species without reopening Blender by replacing `ColorMap` across all tree `SurfaceAppearance` instances.
- **Dual Canopy `PointLight` Fake-GI Trick (Stylized Trees):**
  1. Invisible part at canopy **top** with a `PointLight` tinted to the **leaf color** (lifts dull internal shadows).
  2. Tight low-range **blue** `PointLight` **underneath** the canopy (tints underside shadows cool without bleeding onto the ground).
- **Palette & Atmosphere Lighting:**
  - Replace the default `Sky` **first** (Skybox directly drives `Atmosphere` shading).
  - Daylight stylized baseline: `Lighting.Ambient` = dark blue, `Lighting.OutdoorAmbient` = cool blue, `Lighting.ColorShift_Top` = warm yellow; lower `EnvironmentDiffuseScale` / `EnvironmentSpecularScale` for crisp shadow contrast, then balance `Brightness` and `ExposureCompensation`.
  - For green-heavy exteriors, avoid pure-green `Atmosphere.Color`—use a **muted blue-green blend** unifying sky, water, and grass; tune `Haze` (spread) vs. `Density` (distance falloff) at `ClockTime = 12` before testing sunset/night moods.
  - Pair every finished map with ambient looped `Sound` layers (wind, birds, water, or weather from `roblox-weather-vfx.md`).

---

## 4. Blender / External 3D Asset Workflow (When Exporting to Roblox Studio)

Use these techniques when authoring custom meshes in **Blender** (or replicating parametric shapes in **CloudCode 3D Studio**):

- **Deformed Octagon Ground Slabs:** Start with an 8-vertex Cylinder → keep top face → shift vertices (`G`) into ~8 irregular variants → extrude (`E`) down → enable Backface Culling check → `Alt+N` → `Recalculate Outside`.
- **Faceted Stylized Rocks (2 Methods):**
  1. *Bisect Method:* Elongated UV Sphere → Edit Mode → `Bisect` (`Clear Outer`/`Inner` + `Fill`) repeatedly until zero curved faces remain.
  2. *Procedural + Decimate Method:* Cube → `Subdivision Surface` (level 4) → `Displace` (`Voronoi` texture, Size ~1.0) → apply both → `Decimate` (lower ratio to poly budget) → apply → Circle-Select (`C`) noisy center face vertices → `M` → `Merge At Center` for crisp planar facets → `Shade Smooth` + `Auto Smooth`.
- **Stylized Foliage Cards & Spherical Normal Transfer (Painterly Trees):**
  1. Paint **pure white** scattered leaf silhouettes on a `900×900` transparent PNG (optional light Gaussian blur for fluffiness; never heavy blur). Run through **PixelFix** after every edit to eliminate dark mipmap outlines.
  2. Scatter rotated leaf-card Planes into a spherical clump (verify silhouette from all 360°).
  3. Center an enclosing `UV Sphere` over the clump → on the clump mesh add **`Data Transfer`** modifier (`Source = UV Sphere`, `Face Corner Data` → **`Custom Normals`**) → enable **`Auto Smooth`** under Object Data Normals.
  4. Check `Face Orientation` overlay (`L` → `Alt+N` → `Flip` inverted cards) so every viewing side shades cleanly top-bright / bottom-shadowed. Delete/hide the sphere.
- **Modular Props (Fences, Lamps, Palms):** Use 6-sided hex posts (8 sides is unnecessary poly weight); add `Ctrl+R` loop cuts + subtle vertex offsets for 3–4 organic variants; select only vertical edges before `Ctrl+B` bevel; recess lantern glass with double-`I` (individual face inset) + `Alt+E` (Extrude Along Normals). Separate multi-material parts before export (`L` → `P > Selection`).
- **Cavity-Guided Hand-Painted Edge Wear & Export:** Apply base mottled color texture → `U` → `Smart UV Project` → `Texture Paint` mode (`Flat` shading, `Specular Lighting` OFF, viewport **`Cavity`** ON) → hand-paint lighter edge highlights selectively on sharp ridges. **Always run `Image > Save`** (Blender never autosaves painted images!) and export **`.fbx` into the exact same folder as the PNG** so Roblox Studio's `Import 3D` auto-links the texture.

---

## 5. Cross-Skill Mixing Matrix (Use Together Automatically)

| Map Requirement | Combine This Skill With |
| :--- | :--- |
| Houses, docks, bridges, medieval/modern buildings | `stud-modeling-basics.md` + `cloud_vault_recommend("map building")` |
| Rain, downpours, lightning, snow, blizzard, sandstorm | `roblox-weather-vfx.md` |
| Waterfalls, campfire sparks, magic shrines, aura zones | `roblox-animation-vfx.md` + Cloud Vault `VFX-Designer-v2.0` |
| Custom procedural GLB/FBX vehicles, hero trees, props | `studio3d-pro-modeling.md` (only when 3D Studio export is requested) |
| Interactive doors, teleports, day/night cycles, ambience | `roblox-luau-basics.md` |
