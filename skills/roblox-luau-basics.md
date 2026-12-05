# Roblox Luau Basics

A concise reference skill for writing clean, modern, idiomatic Roblox Luau scripts through MCP tools.

## Core Conventions

- Always start scripts with `--!strict` when writing new modules so the Luau typechecker catches mismatches early.
- Prefer `task.wait()`, `task.spawn()`, `task.defer()`, and `task.delay()` over legacy `wait()`, `spawn()`, and `delay()`.
- Fetch Roblox services via `game:GetService("ServiceName")` at the top of the file rather than direct dot access (`game.Workspace`).
- Use `local` variables everywhere; avoid globals (`_G` / `shared`).

## Architecture & Placement

| Location | Purpose |
| --- | --- |
| `ReplicatedStorage` | Shared `ModuleScript` libraries, `RemoteEvent`s, `RemoteFunction`s, and reusable templates |
| `ServerScriptService` | Authoritative server `Script`s and server-only modules |
| `StarterPlayer.StarterPlayerScripts` | Client `LocalScript`s (UI controllers, input, camera, visual effects) |
| `Workspace` | World geometry, interactive models, and physical assemblies |

## Safe Instance Creation Pattern

```luau
--!strict
local Workspace = game:GetService("Workspace")

local function createMarker(name: string, position: Vector3): Part
	local part = Instance.new("Part")
	part.Name = name
	part.Size = Vector3.new(2, 2, 2)
	part.Position = position
	part.Anchored = true
	part.Material = Enum.Material.SmoothPlastic
	part.Color = Color3.fromRGB(99, 102, 241)
	part.Parent = Workspace -- Always set Parent last for best performance
	return part
end
```

## Security & Networking Rules

- Never trust client input on the server. Validate argument types, distance bounds, cooldowns, and ownership inside `RemoteEvent.OnServerEvent` handlers.
- Keep `RemoteEvent` payloads minimal (IDs, enums, numbers) rather than sending full tables of arbitrary properties.
- Disconnect temporary RBXScriptConnections or attach cleanup to `Instance.Destroying` to prevent memory leaks.

## Debugging & Verification Checklist

1. Wrap uncertain API calls (e.g., `DataStoreService`, `MarketplaceService`, `HttpService`) in `pcall`.
2. Guard `WaitForChild(name, timeout)` with a timeout and handle `nil` cleanly.
3. Prefer `PivotTo(cframe)` over legacy `SetPrimaryPartCFrame` when positioning `Model`s.
