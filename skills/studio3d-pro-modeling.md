# CloudCode 3D Studio Pro Modeling Guide

Use this skill whenever building, inspecting, or refining 3D models inside **CloudCode 3D Studio** (`studio3d_build`, `studio3d_render`, `studio3d_lighting`, `studio3d_scene_info`, `studio3d_export`).

## Core Coordinate & Grounding Rules

- **`+Z` is forward** (front nose, facade, or barrel points toward `+Z`; rear points toward `-Z`).
- **`+Y` is up**, and the lowest resting surfaces (tires, foundation, feet, baseplate) MUST sit cleanly at **`Y = 0`**.
- **`+X` is right** (`side: 1`), **`-X` is left** (`side: -1`).
- Never leave floating parts: every trim, window frame, chimney, spoiler, or mirror must overlap or rest directly against its parent surface.

## Building High-Quality Models (No Toy Boxes)

1. **Choose the right builder for the subject:**
   - **Vehicles:** Use parametric `vehicle` archetypes (`f1_openwheel`, `le_mans_lmp`, `gt_coupe`, `hypercar`, `muscle`, `rally_hatch`, `cyberpunk`, `offroad_buggy`) combined with custom detail parts (`airfoilWing`, `wheel`, `loft`, `bevelbox`). Vary silhouette, palette, rim style, lighting, and trim per prompt—never repeat the exact same generic car.
   - **Trees & Organic Nature:** **NEVER** build trees out of stacked cylinders and shiny spheres ("lollipop trees"). ALWAYS use `{ "type": "tree", "species": "oak"|"pine"|"sakura"|"autumn"|"willow"|"palm"|"dead"|"stylized", "height": 6.8, "detail": "high", "seed": 42 }` (optionally layered with `groundDetail: true`, custom `barkColor`, `leafColors`, `canopySpread`) or custom procedural `script` using `helpers.buildTree(...)` and organic displaced meshes with matte roughness (`0.82–0.92`).
   - **Stud / Voxel Buildings & Props:** Build on a crisp uniform grid (`0.5` or `1.0` unit modules), apply `"texture": "studs"` on classic brick/voxel surfaces, mix secondary accents (`wood`, `brick`, `metal`, `concrete`, `marble`), add recessed windows with frames + mullions, overhanging pitched roofs (layered `box` or `wedge`), porches, chimneys, paths, and subtle vegetation or props so silhouettes read rich from every angle.
   - **Weapons / Mechanical / Architecture:** Combine `architecture`, `weapon`, `loft` / `smoothLoft`, `sweep`, `hollowRevolve`, `bevelbox`, `cylinder`, `torus`, and `mirrorX: true` for exact left-right symmetry.
2. **Material & Lighting Discipline:**
   - Use 3–5 cohesive colors (primary body, secondary trim, dark hardware/frame, subtle emissive/accent).
   - Keep rubber/matte surfaces high-roughness (`roughness: 0.8–0.92`, `metalness: 0.02–0.05`); keep painted metal glossy (`roughness: 0.2–0.35`, `metalness: 0.5–0.85`); keep glass tinted & translucent.
   - Pick a matching lighting preset (`studio`, `daylight`, `sunset`, `night`, `cyberpunk`, `dramatic`).

## Mandatory Visual Self-Critique Loop

1. Before building a complex style (e.g., stud-voxel house, map prop, vehicle), call `cloud_vault_recommend` to inspect relevant guides or reference renders from the Cloud Vault when available.
2. Build the scene with `studio3d_build` (declarative `parts` JSON).
3. **Always** check `studio3d_scene_info` or floating-part warnings, and capture at least one `studio3d_render` (`three_quarter`, plus `front`/`back`/`top` for complex builds) to visually inspect proportions, gaps, grounding, and silhouette.
4. Fix any visual defects with a refined `studio3d_build` call before finishing.
5. For characters, pets, or creatures that should be animatable, call `studio3d_rig` (`action: "auto"` | `"quadruped"` | `"biped"` | `"custom"`, `showSkeleton: true`, `animation: "idle"` | `"walk"` | `"happy"`). Rigged `.glb`/`.gltf` and `.py` exports automatically include skeletal bones and animation clips for Roblox Studio and Blender.
6. Optionally save finished reusable specs into the Local Vault (`local_vault_save`) or export via `studio3d_export` (`glb`, `obj`, `stl`, `py`) / `studio3d_convert` (`blend`, `fbx`).
