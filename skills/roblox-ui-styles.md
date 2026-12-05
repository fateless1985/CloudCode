# Roblox UI Design & Styles Guide

Clean guidelines for creating crisp, responsive Roblox `ScreenGui` interfaces with consistent typography, spacing, and icons.

## Responsive Layout Rules

- Always set `ScreenGui.ResetOnSpawn = false` for HUDs/menus and `IgnoreGuiInset = true` for full-bleed backdrops or overlays.
- Use `Scale` (`UDim2.fromScale`) with `UIAspectRatioConstraint`, `UISizeConstraint`, and `UIScale` so layouts stay sharp across Phone, Tablet, Console, and 4K Desktop.
- Use `UIListLayout` / `UIGridLayout` + `UIPadding` instead of hardcoding pixel positions for repeated items (shop grids, inventory slots, hotbars, leaderboards).

## Visual Hierarchy & Polish

- Pick one clear visual style per game and stick to it:
  - **Clean Glass / Modern HUD:** Dark translucent containers (`BackgroundTransparency: 0.15–0.28`), subtle `1px` `UIStroke` (`Transparency: 0.72`), soft `UICorner` (`10–14px`), crisp `GothamMedium`/`BuilderSans` text.
  - **Stylized Simulator / Arcade:** Bold rounded cards (`UICorner` `14–18px`), high-contrast `2–3px` dark outlines (`UIStroke`), vibrant `UIGradient` fills, clear drop-shadow base frames, juicy hover/press tweens (`TweenService`, `Quad`/`Back` easing, `0.12–0.18s`).
- Maintain accessible contrast (light text on dark surfaces or dark text on bright buttons) and readable sizing (`TextScaled = true` paired with `UITextSizeConstraint`).
- When icons are needed, check `cloud_vault_search` (filter `ext: "png"` or `"svg"`) or `cloud_vault_recommend` for matching UI icon references before sketching placeholder shapes.
