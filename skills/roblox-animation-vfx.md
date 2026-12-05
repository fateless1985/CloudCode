# Roblox Animation & VFX Guidelines

Practical conventions for smooth character animations and frame-rate-friendly visual effects in Roblox Studio.

## Character Animation (`Motor6D` & `KeyframeSequence`)

- Author poses in joint-local space relative to each `Motor6D`'s resting `C0` / `C1` transform rather than mutating world `CFrame`s directly.
- Store generated `KeyframeSequence` assets cleanly inside `<TargetRig>.AnimSaves` (or `ReplicatedStorage.Animations`) so Roblox Animation Editor and `KeyframeSequenceProvider` can preview and publish them cleanly.
- Use `Enum.PoseEasingStyle.CubicV2` (or `Quad` / `Sine`) with purposeful anticipation, contact/impact, follow-through, and settle beats instead of robotic linear interpolation.
- Always specify `Priority` (`Core`, `Idle`, `Movement`, `Action`, `Action2`–`Action4`) and `Loop` explicitly on the `KeyframeSequence`.

## Performance-Safe VFX & `ParticleEmitter` Fundamentals

- Keep active `ParticleEmitter` rates bounded (`15–60/s` for sustained loops; `Emit(n)` bursts for impacts) and cap `LightEmission` / `Brightness` so Bloom does not blow out the screen.
- **White-PNG Texture Pipeline:** Source or author **pure white** PNGs on transparent alpha so `ParticleEmitter.Color` (`ColorSequence`) tints cleanly without muddying. When increasing `LightEmission`, compensate by **darkening `Color`** so additive glow does not wash out hues to flat white.
- **Orientation & Squash Math:**
  - `FacingCamera` (billboards), `FacingCameraWorldUp` (upright rain/pillars; positive `Squash` stretches tall & thin), `VelocityPerpendicular` (flat shockwaves/ripples — requires non-zero `Speed = 0.001`), `VelocityParallel` (aligned along velocity vector — note `+X` aligns with velocity, so use negative `Squash` to stretch along motion).
- **Motion & Timing Controls:** Combine `Size` (`NumberSequence` birth → peak → dissipate), `Transparency` (always fade in/out cleanly), `Drag` (`2–5` clusters bursts tightly near origin), `Acceleration`, `LockedToPart` (`true` for rigid body auras, `false` for trails behind movement), and `TimeScale = 0` for instant freeze-frame / hit-stop effects.
- Combine 3 layers for impactful abilities: **core flash** (short `0.1–0.2s` burst), **directional trails/sparks** (`VelocityInheritance`, `Drag`, `Squash`), and **subtle ground ring or smoke dissipate** (`Size` + `Transparency` `NumberSequence` curves).

## 4-Layer Body Aura Stack (Character Auras)

Build rich stylized character auras by stacking 4 distinct `ParticleEmitter` layers inside the character limbs/root (`LockedToPart = true` for inner aura, `false` for drifting sparks):
1. **Smoke Base:** Soft volumetric colored aura wrapping the body.
2. **Specs / Sparks:** Fine rising ambient specks with varied `Rotation` and `RotSpeed`.
3. **Glitter / Flare:** Bright small flare accents (`LightEmission = 0.8–1.0`, darker saturated `Color`).
4. **Lightning / Arcs:** Snappy short-lifetime electric bolts or energy streaks.

## Luau VFX Scripting Pattern (Clean Runtime Architecture)

- Organize assets cleanly: templates in `ReplicatedStorage.VFX`, sounds in `ReplicatedStorage.SFX`, helper modules (`CameraShaker`, rock/crater module) in `ReplicatedStorage.Modules`, and spawn all live runtime clones inside a dedicated `Workspace.fx` folder.
- **Clone → Position → Parent → Emit/Toggle → Cleanup:**
  - Write two tiny reusable helpers looping over `effect:GetDescendants()`: `emitParticles(effect)` calling `:Emit(count)` on every `ParticleEmitter`, and `enableParticles(effect, state)` toggling `.Enabled` on `ParticleEmitter`, `Beam`, `Trail`, and `PointLight`.
  - Layer **continuous lingering effects** (`enableParticles(linger, true)`) with **instant impact bursts** (`emitParticles(burst)`) + optional ground crater/debris rocks, `CameraShaker:ShakeOnce(mag, rough, fadeIn, fadeOut)`, and a brief `ColorCorrectionEffect` tint/contrast flash for snappy impact frames.
- Clean up all temporary VFX clones deterministically using `Debris:AddItem()` or `task.delay()` after `Lifetime.Max` expires.
