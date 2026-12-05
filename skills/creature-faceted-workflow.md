# Faceted Low-Poly Creature Modeling Workflow (Staged Part-by-Part Build)

Complete staged production workflow for building low-poly faceted, LEGO/stud-style creatures and bosses for Roblox (under **7,000 triangles**) in **Blender (headless Python)** or **CloudCode 3D Studio**, moving methodically from reference tracing and gray silhouette blockout to coverings, flat-color stud finish, and 10-point visual verification.

> Combine this workflow with `creature-heads-fur-accessories.md` (part-by-part anatomy & geometry stations) and `creature-hydra-rigging-pipeline.md` (multi-part smooth vertex blending, rigging & pose QA).

---

## 1. Core Working Rules & Visual Honesty

- **Stop after every stage** and present multi-angle comparison views beside the user's references before advancing to the next stage.
- **Never claim "it matches" without visual proof.** Show front, side, back, and 3/4 renders (plus close-ups of the head/details) and explicitly list remaining differences and untested areas (such as Roblox import or rigging).
- **Latest user instructions override older guides and references.** When corrected, change only what was requested.
- **Clarify ambiguous reference shapes before building:** if a silhouette region could be two very different features (beard vs. mane tuft vs. strap), state your reading and confirm first.
- **Safety & versioning:**
  - Always back up source scripts/files before a major revision round.
  - Never overwrite an approved delivery folder—write each stage or revision into a new versioned folder.
  - Never touch a user's open Blender window; run headless Blender separately (`blender -b --factory-startup --python script.py`).
  - Never upload, publish, or download assets without explicit user confirmation.

---

## 2. The Approved Faceted Creature Style

- **Faceted low-poly solids (LEGO / stylized voxel-faceted feel):** flat planes, crisp corners and edges, **no smoothing and no subdivision** (only thin flexible wing membranes may use crease-limited smooth shading during rigging).
- **Part-by-part closed solids:** every readable anatomical form is its own closed solid with its own color/value tone. **Never** build a head or body as one continuous lofted skin colored in bands.
- **Color, studs & glow discipline:**
  - Flat saturated tones per face (or deliberate vertex-color blends only when explicitly requested). No muddy gradients.
  - Uniform square stud texture applied via UVs (adds zero triangles); **keep studs OFF smooth surfaces** such as horns, claws, teeth, blades, fins, and armour plates.
  - **Emissive glow strictly on eyes and gems only.**
- **Triangle budget:** **7,000 triangles maximum** (target **6,000–7,000**) counted **after** hidden-surface removal in the final export. Keep the mid-stage check budget slightly higher (~7,600–7,700) because final hidden-surface trimming typically saves ~550–650 triangles.
- **Strict anatomical rooting:** every part grows from its true anatomical origin—mane from the top and sides of the head down the neck, horns from the skull, tail from the rump. Never hang a feature off a neighboring part (e.g., never hang a chin beard from the neck).
- **Reference faithfulness:** add no invented shapes missing from the reference; build the back strictly from the back view and mark any unshown view (e.g., underside) explicitly as **GUESSED**.

---

## 3. Coordinate Mapping & Modular Code Architecture

When scripting procedural creatures (Blender Python or CloudCode 3D Studio scripts):

- **Reference-pixel coordinate system:** write points directly in reference-sheet pixel coordinates `(dx, s, r)`—sideways offset from the front centre line `dx`, forward/back column `s` from the side view, and vertical row `r`—then pass them through one shared converter function into 3D space (facing `-Y` in Blender or `+Z` in CloudCode 3D Studio, resting cleanly on the ground plane).
- **One module per part family (keep each under ~250 lines):**
  1. `common` — palette tones, coordinate converter, shared solid builders (`hull`, `rings_solid`, `spike`, `horn`, `sheet`, joint `pivot`).
  2. `body` — torso masses, spine plates, back spikes.
  3. `head` — modular skull, sockets, brow, eyes, cheek, muzzle, jaw, teeth, ears, ornaments.
  4. `horns` / `antlers` — tapered tubes, sleeves, spikes, crystals.
  5. `mane` / `fur` — dark root core + tiered notched leaf/fur blades.
  6. `foliage` / `tail` — segmented core + blade rows or plates.
  7. `armour` / `accessories` — bevelled shield plates, slanted straps, framed gems, vines/cords.
  8. `model` entry point — calls each family builder in order, runs cleanup, generates stud UVs, sets joint pivots, and exports `.blend`/`.glb`.
- **Landmark reuse rule:** when the user approves a head or body part from a previous model, carry over its exact vertex stations via two landmarks (e.g., nose tip + eye row) plus a width scale factor rather than redrawing from memory.

---

## 4. The 5-Stage Build Pipeline

### Stage 0 — Setup
- Organize reference sheets (`front`, `side`, `back`, `3/4`, `head/detail close-ups`, and `exploded` if available).
- Confirm major build choices upfront when ambiguous (jointed vs. static, stud style, triangle cap, open vs. closed jaw, straight vs. posed tail).

### Stage 1 — Reference Tracing (No 3D Yet)
- Establish the true vertical centre line on both front and back views.
- Trace **every view and every part** until nothing is blank: torso masses, neck, each leg segment, paws and toes, head sub-parts, horns, individual fur/leaf locks, armour, and gems.
- **Far legs must be separate outlines ("behind" polygons):** merging near and far legs in a side trace makes hind legs drastically too thick.
- Classify lines per view: outer silhouette, part boundaries, raised ridges, sunk seams, and color-only lines (no geometry).
- **Practical tracing tips:**
  - For very dark creatures, trace on a brightened copy while keeping the original for color reference.
  - Always trace facial landmarks (brow, eyes, nostrils, mouth) by hand—auto-tracers miss them.
  - Trace fur as individual locks, not giant blobs; clean stray highlight noise on shiny gold/metal.
- **STOP:** show traced line maps for approval.

### Stage 2 — Gray Shape (Silhouette & Proportions)
Use value-separated grays (pale parts stay pale gray, dark parts stay dark gray, no studs, no glow) so facial planes remain readable without color.
- **Torso:** chest, waist, and hips as a few large closed solids built from **8-point rings** with crisp flat planes.
- **Neck:** thick, tapered, seated cleanly into chest and skull.
- **Legs:** closed **6-sided** rings per limb segment with a sharp front and back ridge (`SHOULDER = 0.27` depth ratio), 4–9 rings per limb, ~2× thicker at thigh/shoulder than at the ankle, alternating wide knees/cuffs with pinched joints.
  - **Hind legs must zigzag:** thigh slopes down-and-back to the hock, then lower leg slopes down-and-forward to the foot. Never build straight vertical posts.
- **Paws & Toes (Critical Proportion Rule):**
  - Keep paws **only slightly wider and longer than the ankle** even if concept art exaggerates them (approved benchmark: **70 wide over a 66 ankle**, height `0.82` and toe length `0.78` of raw trace). Oversized feet are consistently rejected.
  - Build **3 large pale domed toes + 1 smaller shaded inner toe**, middle toe leading and others stepped back, separated by a ~1-pixel dark slit. Each toe = 1 hull of 7 stations (flat sole, upright face, knuckle, dome, back), dark claw seated at the toe face, darker heel block behind.
- **Head, fur core, major mane/tail volumes, and armour masses:** block out with exact profile steps (see `creature-heads-fur-accessories.md`).
- **Diagnostic check & fix loop:** compare front/side/back silhouettes and eye visibility (`<= 15%` hidden from all views), fix the largest shape errors one root cause at a time, and note where concept art views contradict each other.
- **STOP:** show 8-view turnaround + close-up head/foot comparisons beside the reference.

### Stage 3 — Coverings & Secondary Details (After Gray OK)
- Add tiered notched leaf/fur layers, vines, 3-sided rune cords, framed gem settings, slanted open leg straps (never level bracelets), bark/thigh slabs, throat/belly/tail plates, eye rims, mouth lines, and toe knuckles.
- **STOP:** show close-up detail comparisons and updated triangle count.

### Stage 4 — Colour, Studs & Final Export
- Sample base colors directly from close-up references, then tune by eye for clean saturation and value contrast.
- Apply uniform square stud UVs on body/skin (bigger spacing on wings if applicable) and disable studs on smooth parts.
- Set emissive glow strictly on eyes and gems.
- Run final hidden-surface cleanup (for rigged builds, trim **only within the same bone**—see `creature-hydra-rigging-pipeline.md`), export `.blend` and `.glb`, then **reopen the exported `.glb`** to verify final triangle count, materials, and zero loose parts.
- **STOP:** deliver comparison sheets + honest list of remaining differences and untested items.

---

## 5. Pre-Show 10-Point Verification Checklist

Verify every single item by eye before showing a build:
1. **Side profile reads as strongly as the front:** clear forehead/brow/bridge/muzzle steps, slim closed forward jaw.
2. **Head built from separate toned solids:** deep recessed sockets, eyes visible from front, side, and both 3/4 views (`<= 15%` occluded).
3. **Zero floating or mis-rooted parts:** nothing hangs off the wrong parent or leaves air gaps from profile/3/4.
4. **Fur/mane reads full, pointed, notched, uneven, and rooted:** lies on the body with no balding patches or visible dark core.
5. **Legs angular, thick, and zigzagged:** far legs traced and modeled separately from near legs.
6. **Paws tightly proportioned to ankles:** 3 big domed toes + 1 shaded inner toe + claws + heel.
7. **No level bracelet rings on legs:** all straps and vines slant and taper cleanly.
8. **Accessories match reference shape, count, thickness, and tilt:** gems sit inside holders and are never covered.
9. **Back view matches the back reference** (not guessed from the front).
10. **Final triangle count `<= 7,000`** after hidden-surface removal, with zero see-through holes after trimming.

---

## 6. Headless Blender Stability & Low-Overhead Tips

- Run headless Blender with deterministic low-thread environment flags:
  `OMP_NUM_THREADS=1`, `OPENBLAS_NUM_THREADS=1`, `PYTHONDONTWRITEBYTECODE=1`, `PYTHONIOENCODING=utf-8`.
- Never trust a generic "Blender failed" exit message—inspect the Blender log file.
- An `EXCEPTION_ACCESS_VIOLATION` or `atio6axx.dll` crash usually indicates very low free system RAM/VRAM: close heavy apps and retry once.
- Keep sessions focused on one creature at a time; make targeted small edits to individual part modules rather than rewriting the whole model script.
