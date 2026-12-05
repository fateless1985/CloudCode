# Roblox Stud Modeling Basics

A starter skill for building clean, well-proportioned Roblox `Model` assemblies programmatically using Luau and standard stud geometry.

## Scale & Proportions (R15 Reference)

- **1 stud** ≈ 0.28 meters (classic Roblox scale).
- **R15 character height**: ~5.5 studs tall, ~2 studs wide.
- **Standard doorway**: 5–6 studs wide, 8–9 studs tall.
- **Floor-to-ceiling story height**: 12–16 studs (gives comfortable camera clearance).
- **Stair step**: 0.75–1 stud rise, 1.5–2 studs tread depth.

## Clean Model Construction Rules

1. **Group everything in a `Model`**: Never leave loose parts scattered in `Workspace`. Set `model.PrimaryPart` to a centered anchor or baseplate part so `model:PivotTo()` works reliably.
2. **Anchor static props**: Set `part.Anchored = true` on architectural and decorative parts. For movable models, weld all parts to `PrimaryPart` using `WeldConstraint` and keep `Anchored = false`.
3. **Avoid Z-fighting**: Offset overlapping panels, trim, decals, or glass panes by at least `0.02`–`0.05` studs so coplanar faces do not flicker.
4. **Surface finish**: Use `Enum.SurfaceType.Smooth` on modern props, or intentional `Studs`/`Inlet` surfaces only when targeting classic brick aesthetics.

## Reusable Helper Pattern

```luau
--!strict
local function addPart(parent: Instance, props: {
	Name: string,
	Size: Vector3,
	CFrame: CFrame,
	Color: Color3,
	Material: Enum.Material?,
	Transparency: number?,
	CanCollide: boolean?,
}): Part
	local p = Instance.new("Part")
	p.Name = props.Name
	p.Size = props.Size
	p.CFrame = props.CFrame
	p.Color = props.Color
	p.Material = props.Material or Enum.Material.SmoothPlastic
	p.Transparency = props.Transparency or 0
	p.CanCollide = if props.CanCollide == nil then true else props.CanCollide
	p.Anchored = true
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Parent = parent
	return p
end
```

## Material & Palette Tips

- Pair a matte base (`SmoothPlastic`, `Concrete`, `Slate`) with contrasting accents (`Metal`, `WoodPlanks`, `Neon` at moderate brightness).
- Keep a consistent 3–4 color palette per asset (primary body, secondary trim, dark hardware, accent light).
- Use `PartType.Cylinder` (note: cylinder axis is along local **X**, so rotate `CFrame.Angles(0, 0, math.rad(90))` for upright pillars) and `WedgePart` for roofs, ramps, and chamfers.
