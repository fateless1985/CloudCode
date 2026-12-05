# Roblox Realistic Weather & Atmospheric VFX

Practical recipe for building cinematic, frame-rate-friendly Roblox weather systems (**Light Rain**, **Heavy Rain / Downpour + Lightning**, **Light Snow**, **Heavy Snow / Blizzard**, and **Sandstorm**) combining layered `ParticleEmitter` volumes, `Lighting`/`Atmosphere`/`Clouds`, reflective puddle tricks, wind sway, and ambient audio.

---

## 1. Core Architecture & Particle Budget Rules

Roblox caps active particles at roughly **400/s on PC** and **100/s on mobile**. To make weather look dense without lag:

- **Never cover the whole map with one giant emitter part.** Size transparent emitter carrier parts (`Anchored = true`, `CanCollide = false`, `CanQuery = false`, `CanTouch = false`, `CastShadow = false`, `Transparency = 1`) to **50–100 studs wide** and move/follow them around the local player camera/character on the client (`RunService.RenderStepped` or `Heartbeat`) so 100% of the particle budget stays visible around the player.
- **More drops per particle ("Cluster Textures"):** For heavy rain, blizzards, and sandstorms, use multi-drop / multi-flake textures (many streaks or flakes packed into a single image) instead of 1 particle = 1 drop.
- **Tight spawn height & lifetime:** Place overhead emitters just high enough that the spawn plane stays hidden, and tune `Lifetime` so particles slightly clip the ground (`Lifetime ≈ SpawnHeight / Speed`) rather than despawning mid-air or burning budget underground.
- **Always fade in & fade out:** Set `Transparency` `NumberSequence` to `1` at `t = 0` and `1` at `t = 1` so particles never visibly pop in or vanish abruptly.
- **Provide a quality tier multiplier:** Scale `Rate` to **~33% on Low/Mobile** graphics — well-layered mist + cluster textures still look convincing at 1/3 rate.
- **Non-zero speed for `VelocityPerpendicular`:** Ground splashes, ripples, and window droplets using `Enum.ParticleOrientation.VelocityPerpendicular` MUST set `Speed = NumberRange.new(0.001)` (never `0`), otherwise Roblox cannot compute the perpendicular orientation vector.

---

## 2. Weather Recipes

### A. Light Rain
1. **Overhead Raindrops (`50–100` stud carrier raised above camera)**
   - `Orientation = Enum.ParticleOrientation.FacingCameraWorldUp`
   - `EmissionDirection = Enum.NormalId.Bottom`
   - `Speed = NumberRange.new(90, 115)` (fast fall — low speeds make rain look like drifting snow)
   - `Lifetime`: tight to ground height (slight ground clip)
   - `Color`: subtle translucent cool-white / pale-blue (`Color3.fromRGB(210, 224, 240)`), **never neon-white blobs**
   - `Transparency`: `1 -> 0.55..0.75 -> 1`
   - `SpreadAngle = Vector2.new(3, 3)` (keep rain uniform; do not over-spread)
2. **Ground Splash Layer (transparent carrier on ground)**
   - `Orientation = Enum.ParticleOrientation.VelocityPerpendicular`, `Speed = NumberRange.new(0.001)`
   - `Transparency`: semi-opaque start fading smoothly to `1`
   - `Size`: small-to-slightly-larger `NumberSequence` with non-zero envelope for natural scale variation
3. **Ground Puddle Ripples (transparent carrier on ground)**
   - `Orientation = Enum.ParticleOrientation.VelocityPerpendicular`, `Speed = NumberRange.new(0.001)`
   - `Lifetime = NumberRange.new(3)`, `Rate = 50` (scaled by quality), `Rotation = NumberRange.new(0, 360)`
   - `Transparency`: fade in & out (`1 -> 0.45 -> 1`); `Size`: subtle outward growth
4. **Optional Window Raindrops (thin transparent part matching glass pane)**
   - 8×8 Flipbook (`FlipbookLayout = Enum.ParticleFlipbookLayout.Grid8x8`, `FlipbookFramerate = NumberRange.new(32)`, `FlipbookMode = Enum.ParticleFlipbookMode.Loop`)
   - `Orientation = Enum.ParticleOrientation.VelocityPerpendicular`, `Speed = NumberRange.new(0.001)`, `EmissionDirection` matching glass normal, fade in & out
5. **Light Rain Environment (Crucial — lighting sells 50%+ of the effect)**
   - Overcast `Sky` + `Workspace.Terrain.Clouds`: **high `Cover` (`0.78–0.90`)**, **low `Density` (`0.25–0.45`)** so clouds cover the sky without turning pitch-black.
   - **Cool & dull mood (avoid punchy high-contrast lighting!):**
     - `Lighting.ColorShift_Top`, `Lighting.OutdoorAmbient`, and `ColorCorrectionEffect.TintColor` tinted subtle cool blue-gray (e.g. `Color3.fromRGB(185, 200, 220)`).
     - `ColorCorrectionEffect.Saturation = -0.25` to `-0.40`, `Contrast = -0.05` to `-0.15` (dull overcast realism).
     - Lower `Lighting.ExposureCompensation` slightly (`-0.1` to `-0.3`) if scene feels too bright.
   - `Atmosphere`: light mist (`Density = 0.25–0.35`, cool gray-blue `Color` and `Decay`). Optional gentle `BloomEffect` & `DepthOfFieldEffect`.
   - Wet surfaces: darken albedo slightly and reduce roughness / increase specular response.

---

### B. Heavy Rain / Downpour + Lightning + Reflective Puddles
1. **Cluster Raindrops:** Swap single-drop texture for a **multi-drop cluster texture** and add strong horizontal wind `Acceleration` (e.g. `Vector3.new(25, -40, 10)`) so rain slants in gusts.
2. **Falling Mist ("Secret Ingredient"):**
   - 8×8 Looping Flipbook (`Grid8x8`, `FlipbookMode = Loop`), `Transparency` soft fade in & out (`1 -> 0.72 -> 1`), `Size` starts large and shrinks slightly.
   - `Lifetime` reaches just to ground; high variation in `Rotation`, `RotSpeed`, and `Speed`. Overlay directly with raindrops.
3. **2-Layer Ground Combo:**
   - **Hit Splash:** 4×4 OneShot Flipbook (`Grid4x4`, `FlipbookMode = OneShot`), `Size` curve `0 -> sudden spike -> slight shrink`, fade in/out with envelope randomness, plus wind `Acceleration` + puddle ripples.
   - **Wisping Ground Mist:** 8×8 Looping Flipbook with high `Speed` + lateral `Acceleration` to sweep across the floor. **Duplicate and offset slightly** to stack depth.
4. **Lightning Bolts:**
   - Flipbook `ParticleEmitter` with `FlipbookMode = Enum.ParticleFlipbookMode.OneShot`, `Lifetime = NumberRange.new(1)`, low `Rate` (or scripted `Emit(1)` bursts).
   - Ultra-bright `Color` + `LightEmission = 1` + high `Brightness`, slight negative `Squash` so bolts look razor-thin.
   - **Large carrier part** = random strikes across the skyline; **`1×1` stud part or `Attachment`** = single targeted strike location.
   - Pair strikes with a brief `0.08–0.15s` `Lighting.ExposureCompensation` flash and a distance-delayed thunder `Sound`.
5. **Heavy Storm Environment & Reflective Puddles:**
   - Darken scene further: `Clouds.Density = 0.65–0.85`, lower `Lighting.Brightness` & `ExposureCompensation` (`-0.4` to `-0.7`), thicker `Atmosphere.Density = 0.42–0.55`.
   - **Reflective Puddle Trick (3-Layer Stack):**
     1. Top: road/ground `MeshPart` with `SurfaceAppearance` (`AlphaMode = Transparency`) whose `ColorMap` has transparent cutouts where puddles sit.
     2. Middle (just beneath): thin flat `Part` with a `Highlight` child and **`Part.Transparency > 1`** (around `5–7`; higher turns puddles overly bright) to create glassy reflection sheen.
     3. Bottom: dark base surface underneath the highlight layer.
   - **Wind Sway:** Set `Workspace.GlobalWind` and add lightweight client-side sway to trees, bushes, grass, and banners so the world reacts to storm gusts.

---

### C. Light Snow
1. **Snowflakes:**
   - Use soft, slightly **oblong blob textures** (with gentle `Squash`) rather than intricate geometric snowflakes — blobs look far more realistic in motion.
   - `Orientation = Enum.ParticleOrientation.VelocityParallel` for organic tumbling variety.
   - Slow `Speed` (`6–14`), longer `Lifetime` (`~5s`), wider `SpreadAngle` (`Vector2.new(25, 25)` to `45, 45`) so flakes flutter instead of falling in straight lines, plus varied `Rotation`/`RotSpeed` and gentle wind `Acceleration`.
2. **Ground Frost / Icy Variation:** Reuse the ground puddle ripple emitter with slightly higher opacity and pale icy-white tint.
3. **Snowy Environment (Brighter Diffuse Bounce!):**
   - Snow bounces ambient light everywhere — use a **brighter overcast `Sky`** and **lower `Clouds.Density` (`0.2–0.35`)**.
   - **Lower `Lighting.Brightness`** (avoids harsh directional sun hot spots) while **raising `Lighting.ExposureCompensation` (`+0.2` to `+0.5`)** and `ColorCorrectionEffect.Brightness` (`+0.05` to `+0.15`), keeping `Contrast ≈ 0`, **lowering `Saturation` (`-0.25` to `-0.4`)**, and applying a **cool pale-blue `TintColor`**.
   - Add misty `Atmosphere` (`Density = 0.30–0.42`, bright pale blue-white `Color` & `Haze`).
   - **World Dressing:** Pile snow on roofs, ledges, cracks, and window corners (meshes/decals); leave roads and walkways sparser; desaturate/whiten or remove vibrant green foliage leaves.

---

### D. Heavy Snow / Blizzard
1. **Multi-Flake Cluster Emitter:** Pack multiple flakes per particle, **angle/tilt the emitter part sideways** into the wind, use tighter `SpreadAngle` + strong horizontal `Acceleration` for driving gusts.
2. **Falling Mist:** Same looping 8×8 mist flipbook as Heavy Rain, tinted crisp cold white-blue.
3. **Ground Drifting Snow Mist:** Looping flipbook hugging the floor with fade in/out, strong horizontal `Acceleration`, and **careful single-axis `SpreadAngle`** so drifting snow stays low instead of shooting upward.
4. **Blizzard Lighting:** Keep brightness near Light Snow levels, but **raise `Atmosphere.Density` (`0.55–0.75`)** to obscure distant structures into a true whiteout.

---

### E. Sandstorm
- Same layered structure as Blizzard:
  - Side-angled **multi-grain sand cluster emitter** + strong horizontal wind `Acceleration`.
  - Looping **8×8 falling dust mist** + duplicated **ground-hugging wisping sand mist**.
  - **Warm Ochre / Amber Environment:** Dense dusty `Atmosphere` (`Density = 0.55–0.75`, `Color = Color3.fromRGB(205, 165, 110)`, `Decay = Color3.fromRGB(165, 120, 70)`, high `Haze`), warm desaturated `ColorCorrectionEffect` (`TintColor = Color3.fromRGB(255, 224, 180)`, `Saturation = -0.2`, `Contrast = -0.1`), and strong `Workspace.GlobalWind`.

---

## 3. Sound Design Checklist (Essential for Immersion)

Never ship silent weather — pair every preset with looped ambient `Sound` instances (`Looped = true`, `Playing = true`, smooth volume `Tween` transitions):
- **Light Rain:** Soft steady rain bed + faint breeze.
- **Heavy Rain / Storm:** Dense downpour loop + heavy wind gusts + randomized distance-delayed thunder claps synced to lightning flashes.
- **Light Snow:** Subtle high-altitude cold wind whisper.
- **Blizzard / Sandstorm:** Deep roaring wind bed + whistling gust swells.

---

## 4. Fast Luau Implementation Pattern

When implementing weather in Roblox Studio via `luau:run` or scripts:
- Put weather presets in a clean `ReplicatedStorage.WeatherPresets` `ModuleScript` (Lighting, Atmosphere, Clouds, ColorCorrection, Emitter profiles, Wind, Audio).
- Put a client-side `LocalScript` controller in `StarterPlayerScripts` that:
  1. Smoothly tweens `Lighting`, `Atmosphere`, `Terrain.Clouds`, and `ColorCorrectionEffect` when switching presets (`TweenService`).
  2. Keeps a compact **60×1×60** overhead carrier + ground carrier anchored above/below `workspace.CurrentCamera.CFrame.Position` (with optional raycast roof-occlusion check so rain/snow doesn't spawn inside buildings).
  3. Supports a `Quality` toggle (`High` = 1.0x rate, `Low` = 0.35x rate) and clean `Destroy()` / preset reset so there are zero leaked emitters or duplicate lighting effects.
