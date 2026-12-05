# Faceted Creature Anatomy: Heads, Hair, Fur, Accessories & Details

Detailed part-by-part geometry recipes, exact vertex/edge stations, and anti-pattern rules for sculpting stylized low-poly faceted creatures, beasts, dragons, and Roblox characters. Use alongside `creature-faceted-workflow.md` (stage pipeline) and `creature-hydra-rigging-pipeline.md` (vertex-color blending & rigging).

---

## 1. Heads

### Universal Head Rules
- **Part by part:** every readable facial form is its own closed solid with its own tone—never one single lofted skin colored in strips.
- **Mirror deliberately:** author the right half and mirror to the left; leave only explicitly asymmetrical details unmirrored.
- **Shape the side profile FIRST:** before adding accessories, the side view must clearly read forehead slope → brow → nose bridge → muzzle → lip → chin.
- **Name every primitive volume before building:** e.g., sloped wedge, square block, projecting rectangle with slanted sides.
- **Flat planes & crisp corners:** add bevels only where the reference shows them. Extra triangles do not fix a shapeless form—fix the plane angles instead.
- **Seat every solid:** root each piece inside the solid beneath it so zero floating seams appear from profile or 3/4 views.
- **Default to a long, solid, forward lower jaw** (never set-back or plank-thin) unless the user specifies otherwise.
- Always inspect gray close-ups from **front, side, and both 3/4 views** before coloring.

### 12-Step Head Build Order
1. Skull wedge
2. Cut real eye sockets (dark inner cavity)
3. Forehead plate & proud nose bridge (creates profile steps)
4. Brow slab & thin darkest brow-shadow strip underneath
5. Deep-set eye (+ dark rim if styled)
6. Cheek block & upper cheek ridge
7. Muzzle block, muzzle pads & chin plate
8. Faceted dark nose & nostrils
9. Thin dark mouth line, separate lower jaw & seated teeth/fangs
10. Two-part ears (outer solid + touching paler inner solid)
11. Horns, crest, crown & framed forehead gem
12. Small rooted face leaves/fur tufts

### Proven Head Construction Patterns
- **Deer / Guardian Beast Head:**
  - Skull: 10-point hull per half (mid tone) with 8-point eye socket hulls cut out (near-black walls).
  - Proud light forehead plate + nose bridge; slanted brow slab (low at centre, heavy outside) with thin darkest shadow strip beneath.
  - Eye: 6-point flat emissive slit nudged outward/forward slightly (`+0.7` out, `+0.6` forward) so the nose bridge never occludes it (`<= 15%` hidden).
  - Cheek block + lighter cheek ridge; muzzle block + 2 pale muzzle pads + dark faceted nose; thin dark mouth line, slim lower jaw, pale chin plate.
  - Fangs/teeth: 4-sided shards (fang `3.4 × 3.0`, small tooth `2.6 × 2.2`).
  - Forehead gem: gold diamond rail frame → dark backing → glowing gem inside.
  - Landmark reuse scaling: map approved head points onto a new rig using two landmarks (nose tip & eye row), e.g., `1.85` along side view and `2.0` across front.
- **Multi-Head Dragon / Hydra Head:**
  - Build one shared local-coordinate head recipe `(right, forward, up)` instantiated per head with position, yaw, pitch, scale (`1.14` centre head, `0.97` side heads turned ~`40°`), snout length, and width.
  - Anchor brow, cheek, and eye to a single tapered face-width line so they always sit cleanly on the skull side:
    `half_width = 44 - 0.42 * (forward + 25)`.
  - Store one 5-point slanted `EYE` outline and reuse it for the glowing eye, its dark rim, and occlusion checks.
  - Differentiate each head with dedicated ornaments (ridged horns, ribbed fin crest + side fans, pale smooth horns + nose horn, crown/cheek/ear spikes, frills).
  - **Occlusion fix:** if eyes are heavily hidden (e.g., >30–60%), narrow the snout, reposition the brow, and slightly enlarge the eye shape.
- **Gorilla / Ape Head:**
  - 19-point skull half with cut sockets, light forehead plate, dark temple ridge, thick dipping "angry brow" slab + under-shadow.
  - **Muzzle as ONE smooth flat-fronted block** with rounded corners, straight sides, 5 rows, upper lip furthest forward; separate 4-row chin block; flat sloping cheek plate falling back toward ear with a clean gap beside the muzzle.
  - Avoid: knob noses, stacked-small-block faces, or cheeks merged into the muzzle as one ribbed slab.
- **Big Cat / Tiger Head:**
  - Sloped-wedge nose bridge, square block between eyes, projecting slanted-side rectangular muzzle, staggered interlocking shallow brow/temple planes.
  - Real recessed skull eye pockets + fitted rim + thin eye behind rim; paired whisker-pad planes; continuous lower jaw from hinge to broad chamfered square chin; thick-rooted tapering upper fangs.
  - For **roaring** vs. **closed** jaws, fit two clean configurations (dark interior behind seated roaring teeth; full chin + tucked lining on closed seam).

---

## 2. Hair, Fur, Manes, Feathers & Tails

### Planning & Anti-Defect Rules
- Plan growth origin, flow direction, length, thickness, and keep-clear zones (eyes, ears, horns) before placing geometry.
- **Three-tier massing:** overall volume core first → broad main clumps → a few accent tips.
- Give face, neck, chest, back, and tail distinct flow directions—never stamp one repeated row everywhere.
- **Strict rules learned from rejected builds:**
  - Fur grows from the **top and sides of the head down over the neck**—never hang a chin tuft from the neck.
  - Cover the dark root core completely: no round filler peeking out, no "balding" patches, no dark core showing from behind.
  - Bury every root into the head, neck, or underlying layer; stagger free tips unevenly.
  - **Break symmetry on fur locks:** vary lock sizes, angles, and left/right placement ("copy-paste" even locks look robotic).
  - **Hug the body contour:** fur hanging out behind with air underneath reads like a "floating cape" and gets rejected.
  - Avoid chunky rock-like clumps (never as thick as wide), needle-thin spikes, or smooth helmet hoods.
  - Check from front, side, back, top, and both 3/4 views.

### Approved Building Block: The Notched Leaf / Fur Blade
A single closed faceted solid with a buried root point, sharp tip, raised central midrib, notched edges, and tapered belly underneath:
- **Triangle cost:** 1 notch per side = **18 triangles**; 2 notches per side = **26 triangles** (reserve 2-notch blades for large hero locks).
- **Exact edge stations `(fraction_of_length, fraction_of_half_width)`:**
  - **1-notch:** `(0.40, 1.00)`, `(0.46, 0.66)`, `(0.72, 0.66)`
  - **2-notch:** `(0.12, 0.52)`, `(0.42, 1.00)`, `(0.47, 0.68)`, `(0.70, 0.78)`, `(0.74, 0.46)`
- **Cross-section proportions:** midrib height `0.17` stepping to `0.13` of width; belly depth `0.15`; outer edge drop `0.05`; longitudinal arch `0.07` of length.
- **Per-blade controls:** `root`, `tip`, `width`, `tone`, facing direction, `droop` (sag), and `tip_lift` (upward curl).
- **3-tone shading per blade:** primary half, secondary half, darker underside.

### Layering Recipes
- **Tiered Creature Mane (over dark root hull):**
  | Layer | Width Mult | Notches | Droop | Tip Lift | Length Mult | Placement Notes |
  |---|---:|---:|---:|---:|---:|---|
  | Bright front bib | `1.38` | 2 | `0.07` | `0.12` | `1.16` | Pushed forward for bold chest read |
  | Darker layer behind bib | `1.38` | 1 | `0.07` | `0.06` | `1.12` | Creates deep layered shadow |
  | Broad back & crest rows | `1.12` | 2 | `0.05` | `0.09` | `1.10` | Add high crest rows behind ears |
  | Side sweep | `1.45` | 1 | `0.09` | `0.14` | `1.18` | Radiates outward in front view |
  | Chest leaves | `1.15` | 1 | `0.07` | `0.08` | `1.00` | Add chest-side drape + shoulder tuck leaf to close gaps |
- **Leaf / Fur Tail:** 8-sided tapered core across 6 stations wrapped by 4 blade rows (top, upper side, lower side, under) in 5 steps along the length (each blade covering ~40%), narrowing toward the tip with lifted tips and long end plumes—zero dark core peeking from behind.
- **Back-Hugging Ape/Beast Fur:** map each lock along one spine surface (`distance_along_back`, `angle_from_spine`, root lift `3`, tip lift `27`) so nothing floats; place a dark pad beneath shoulder drapes; prefer fewer broad sculpted locks over noisy small flank clumps.
- **Feathers & Scales:** build separate overlapping thick plates/solids matching reference size, angle, and overlap order—never smooth painted skin, never gappy thin feathers, never shredded notched wing blades, never rod-like tails.
- **Human / Roblox R6 Hair:** keep whole outfit + hair **under 3,000 triangles** (~`1,000` tris for hair). Build a scalp base (zero bald gaps), layer 3 tiers of broad/medium/small clumps staggered in depth with an uneven front fringe, and paint fine strands/highlights in texture.

---

## 3. Accessories & Equipment

- **Bevelled Shield Plates (Shoulder / Hip):** loft 5 rings from one outline: small back ring (sunk deeply, e.g., `38` units into the body so no gap ever shows) → outer edge → bevelled rim stepped out `3` → inner lip stepping down → flat recessed floor. Shade in 3 tones: dark edge, light rim, mid floor.
- **Glowing Runes & Symbols:** model drawn lines/spirals as a **3-sided cord** (radius ~`3.2`) resting just above the plate floor—never a flat painted square or shapeless blob.
- **Slanted Leg Straps (NEVER Level Bracelets):**
  - Never build uniform horizontal rings around limbs—they read as cheap bracelets.
  - Build open, slanted runs defined by stops `(leg_corner, height, half_height, lift_off_leg)`, one tight solid per face stretch, back sunk `3` into the leg, thick across the front and tapering to a point.
  - Front leg recipe: diagonal sweep ending in a leaf/accent, darker edge strip, pointed V-cuff above the paw with darker lip.
  - Encircling vines must also slant (every corner at a different height; e.g., half-height `4`, depth `4.4`, lift `3`).
- **Framed Gems:** always seat gems inside multi-layer holders and never let straps cover them.
  - Chest emblem stack (front to back): gold V → bright heart → gem → vine ring → hexagonal frame → dark mount → wooden side loops.
  - Small leg gems: 6-point diamonds set cleanly between straps.
- **Vines, Cords & Beads:** cord = **3-sided tube** (cheapest closed linear solid); bead = **8-face diamond** threaded on the cord. Hang loops between two real attachment points; let loose drops hang vertically with a bead near the tip.
- **Antlers, Horns & Spikes:**
  - **Antlers:** 6-sided tapered tubes (e.g., `12` base down to `4` tips) with branches rooted inside the main beam, optional 6-sided vine sleeves and 6-sided crystal points.
  - **Ridged Horns:** stacked **5-sided sleeves**, each **8% wider at its base**, tapering to `0.86` at its tip and overlapping **8%** past the previous joint.
  - **Smooth Horns:** one continuous tapered tube.
  - **Spikes (crests, cheeks, spine, claws):** 4-sided pyramids (**6 triangles each**).
- **Fins & Wings:** thin closed skin membranes spanning from root to free edge reinforced by spike ribs. Full dragon wing: shoulder, elbow, wrist, thumb claw, 4 jointed fingers (2–3 bones each), 4 skin panels per side with 3 color bands from wrist to trailing edge.
- **Crowns:** 10-sided thick chamfered ring tilted and seated into the skull, topped with broad points (thick foot + leaning blade) and square studs—never a paper-thin flat band with needle spikes.
- **Saddles, Armour, Cloth & R6 Clothing:** fit pauldron shells and saddle rails tightly to shoulders/back; nest `gem → bezel → collar → chest`; build cloth as one connected folded panel with torn hem clear of the tail. On R6 characters, model silhouette bulges and cut real necklines in mesh, paint fine folds, rig each garment piece to a single R6 limb, and verify with a posed render.

---

## 4. Small Details Summary

- **Eyes:** single flat glow color, sunk deep (`<= 15%` hidden in every view), framed with dark rims where appropriate.
- **Teeth & Claws:** pale or dark 4-sided shards rooted inside the lip or toe face.
- **Feet:** 3 big domed toes + 1 smaller shaded inner toe, `~1.1 px` dark slits, dark claws, darker heel, width barely exceeding ankle.
- **Mouth:** thin dark solid line with separate corners so expressions can turn down cleanly.
- **Surface Breakup:** add angled raised bark/thigh slabs on large flat trunks/legs; add throat, belly, and tail plates plus toe knuckles on dragons.
- **Studs & Lighting:** uniform flat square stud texture (larger scale on wings), **OFF** on smooth parts (horns, claws, teeth, plates); glow strictly on eyes and gems; preserve light/dark value separation during gray-stage checks.

---

## 5. Rejected Anti-Patterns (Never Repeat)

- Head built as one continuous banded skin
- Bulging or nose-occluded eyes
- Set-back or flat plank lower jaw
- Nose shaped like a round knob
- Beard or chin tuft hung from the neck
- Needle-thin spiky fur, chunky "boulder" fur, smooth hood fur, "floating cape" fur, or mirrored identical copy-paste locks
- Bare "balding" torso or dark mane core peeking through from behind
- Level uniform "bracelet" leg rings
- Four equal small toes or oversized clown feet
- Paper-thin flat crown with needle points
- Smooth painted skin where reference clearly shows overlapping feathers or scales

---

## 6. Quick Part-by-Part Pre-Delivery Check

- **Head:** crisp profile steps? Eyes deep & clearly visible from front, side, and both 3/4? Every solid seated? Jaw solid and forward?
- **Fur / Mane:** full, pointed, uneven, rooted, body-hugging, zero core peeking across all views?
- **Accessories:** accurate shape, count, thickness, and tilt? Rooted cleanly? Gems framed and uncovered?
- **Details:** shown close-up side-by-side against the reference with all remaining differences honestly documented.
