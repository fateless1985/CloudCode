# Multi-Part Creature Case Study: Smooth Vertex Blending, Rigging & Pose QA

End-to-end production reference distilled from a **414-part, 5-headed low-poly Hydra Dragon** (**5,789 final triangles**, **82 bones**, **18 automated test poses**). Use this skill whenever building multi-head/winged creatures, upgrading hard per-face colors into smooth vertex-color blends with stud textures, or rigging faceted low-poly creatures cleanly for Blender and Roblox.

> Pair with `creature-faceted-workflow.md` (5-stage build pipeline) and `creature-heads-fur-accessories.md` (head, horn, wing & detail construction).

---

## 1. Staged Production Benchmark (Stages 1–5)

| Stage | Deliverable | Key Metrics & Engineering Notes |
|---|---|---|
| **Stage 1** | Traced outlines & joint plan across front, turnaround, close-up & exploded views | Hand-estimated outlines; brightened copy for dark/black head; missing underside explicitly marked **GUESSED**. |
| **Stage 2** | Value-separated gray shape (`4,782` initial → `4,553` after hidden-face trim) | Silhouette overlap improved via targeted fixes: side `60% → 70%`, front `69% → 83%`, back `56% → 60%`. |
| **Stage 3** | Flat studs, 3-tone wing bands & anatomical plates (`6,200` → `5,406` trimmed) | Added throat, belly, tail plates, eye rims, mouth lines, toe knuckles (~`+1,050` tris). |
| **Stage 4** | Per-face sampled colors + glowing eyes (`0.9` emission) | Verified inside exported `.glb`: ONLY the 5 eye materials emit light. |
| **Stage 4b** | Smooth vertex-color blending + unified stud textures | Cut materials from **29 → 8** and image textures to **2**; eliminated ragged per-face color borders. |
| **Stage 5** | 82-bone armature, per-bone trimming (`5,789` tris), 4 joined meshes & 18-pose QA | Verified in reopened `.glb`: **82 bones**, **5,789 tris**, **0 unweighted vertices**, **max 4 bones/vertex**. |

---

## 2. Modular Assembly for Complex Creatures

- Keep every readable volume as a crisp closed solid with its own stored joint **pivot** (`414` parts total before final rig join):
  - **Torso:** 3 masses (hips, belly, chest) + chest plates + back spikes + 8-segment tail.
  - **Legs:** 4 limbs split into upper, lower, foot pad (barely wider than ankle), and 4 curved-claw toes (stacked tube pieces, not single cones) + raised thigh plates.
  - **Necks & Heads:** 5 necks × 4 segments terminating cleanly inside each head; 5 heads sharing one parameterized recipe with distinct horns, crests, fins, and spikes.
  - **Wings:** shoulder, elbow, wrist, thumb claw, 4 jointed fingers (2–3 bones each), and 4 thin skin panels per side with 3 color bands (deep wrist → mid → pale trailing edge).
- **High-impact silhouette fixes from Stage 2 (apply in priority order):**
  1. **Eye occlusion (`61%` hidden initially):** narrow snout, shift brow, enlarge eye outline.
  2. **Weak head/limb read:** scale centre head up (`1.14`), side heads (`0.97`) pushed outward; thicken necks by `12–22%`; thicken wing arms/wrists.
  3. **Drooping wings:** raise shoulder height and shorten trailing back edge.
  4. **Foot balance:** lengthen toes with curved multi-segment claws while shrinking the foot pad close to ankle width.

---

## 3. Smooth Vertex-Color Blending + Stud Textures (Stage 4b Technique)

When a user asks to soften rough/ragged per-face color transitions **without** abandoning the low-poly faceted look:

1. **Move base color from per-face materials to per-vertex color attributes:**
   - Compute each vertex's base color as the **area-weighted average** of its surrounding faces.
   - Where two parts meet and should blend, tag explicit boundary `fade` points that adopt the neighboring tone.
   - Keep **sharp transitions** where the reference demands crisp boundaries (e.g., colored necks meeting a contrasting red chest—remove accidental smudge fades there).
2. **Multiply a grayscale stud texture over vertex color:**
   - Replace dozens of colored stud materials with **one grayscale stud shading texture per strength** (`0.55` body, `0.75` wings; wing stud UV spacing `1.65×` body spacing) multiplied over vertex color.
   - This dramatically reduces draw calls/material bloat (e.g., **29 materials → 8**, **2 image textures** total).
3. **Prevent channel-clipping color shift (Mustard-Yellow Bug):**
   - Bright stud highlights multiplied onto saturated warm colors (orange/red wing edges) can clip the red channel at `1.0` while green keeps rising, turning orange into muddy mustard yellow.
   - **Fix:** cap the stud highlight multiplier at **`1.12`** and scale/dim all three RGB channels uniformly.
4. **Selective smooth shading:**
   - Keep hard faceted shading across all body/head/plate solids.
   - Enable smooth shading **only on thin bending wing skins** with a **`55°` crease angle limit** so sharp ridges stay crisp.

---

## 4. Rigging Faceted Low-Poly Creatures (Stage 5 Rules)

### Bone Hierarchy & Rest Pose
- **Mesh-free root bone:** keep the root bone carrying zero mesh vertices so game code/animators can move the whole creature cleanly.
- **Logical bone layout (82-bone dragon example):**
  - Core: `root` → `hips` → `belly` → `chest`
  - Tail: 8 sequential bones built **fairly straight in rest pose** (store curled tail as a pose/rotation table so swimming/walking animations stay clean).
  - Legs: 4 × 4 bones (`upper`, `lower`, `foot`, `toes`).
  - Necks & Heads: 5 × (`4 neck bones` + `head` + `hinged jaw`).
  - Wings: 2 × (`upper_arm`, `forearm`, `hand` + `4 fingers` of 2–3 bones each).

### CRITICAL Rule: Same-Bone-Only Hidden-Surface Removal
- For **static** models, global hidden-surface removal trims hidden interior faces everywhere.
- For **rigged** models, **ONLY remove hidden surfaces between parts that ride on the exact same bone!**
- Trimming hidden faces across a joint exposes ugly hollow gaps the moment a neck, leg, jaw, or wing bends. Keeping per-bone trimming preserves watertight joints at negligible triangle cost (e.g., `6,200 → 5,789` tris vs. `5,406` static).

### Mesh Grouping & Weight Painting
- Join the hundreds of solid parts into a small, clean set of **4 meshes sharing 1 armature** by shader behavior:
  1. `*_Skin` (vertex color + body stud texture, rigid weights)
  2. `*_Wings` (vertex color + larger wing stud texture, smooth-weighted membranes)
  3. `*_Smooth` (horns, claws, teeth, plates, fins — no studs, rigid weights)
  4. `*_Eyes` (emissive glow only, rigid weights)
- **Weighting split:**
  - **Rigid faceted parts:** weight `1.0` to exactly **1 bone** (zero rubbery bending on solid armour/heads/limbs).
  - **Bending membranes (wing skins):** weight each vertex to the nearest flanking finger bones (and chest/belly along the inner trailing panel), **maximum 4 bones per vertex**, dropping tiny sub-threshold weights and normalizing cleanly.

---

## 5. Automated Pose QA & Export Verification

Never ship a rig without running a pose stress test and reopening the exported `.glb`:

1. **18-Pose Stress Suite:** test rest, curled tail, wings fully raised / lowered / half-folded / folded, necks up / down, heads turned left & right, jaws wide open, front & hind leg steps, toes curled & lifted, tail wave & raise, and full body twist & lift.
2. **Three automated checks on every pose:**
   - **Lowest-point ground check:** catch feet or wingtips dipping below `Y = 0` (`Z = 0` in Blender).
   - **Maximum membrane stretch check:** measure the worst wing-skin edge stretch ratio (flag excessive stretch—e.g., folded wings stretching >2× may need adjusted fold angles or extra rest-pose slack).
   - **Non-adjacent collision check:** flag newly overlapping parts whose bones are **more than 3 hierarchy links apart** (immediate neighbor joints are allowed to touch).
   - **Angle limits discovered in practice:** verify max wing-up angle before left/right wingtips cross (e.g., cap raise around `~28°`) and verify hind legs clear wing membranes during torso twists.
3. **Contact Sheets & Review GIFs:**
   - Lock every pose render to the **exact same camera framing box** so the creature never jumps between frames.
   - Export review GIFs at readable timing (e.g., **60 ms/frame** with **700 ms holds** on key poses—never 10 ms flicker frames).
4. **Reopen `.glb` Sanity Check:** confirm bone count, triangle count, **0 unweighted vertices**, **<= 4 bones/vertex**, exact emissive material list, and texture count.

---

## 6. Roblox Studio Import & Animation Handoff Notes

Always flag these Roblox-specific steps honestly when delivering a rigged `.glb`/`.fbx`:
- **Vertex color + SurfaceAppearance / texture:** verify how Roblox Studio blends imported vertex colors with `SurfaceAppearance` or `TextureID` inside a real test place—bake a color+stud texture atlas if Roblox overrides vertex colors on your target shader.
- **Eye glow halo:** `.glb` emissive materials do not automatically create a soft halo in Roblox; pair with `Neon` material or tuned `Lighting.BloomEffect` in Studio.
- **Locomotion stage:** foot-planting IK, eyelid blinking, and ground-contact clamping belong to the dedicated walk/fly animation pass (build one clip at a time and review at normal + half speed).
