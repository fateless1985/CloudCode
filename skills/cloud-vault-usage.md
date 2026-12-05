# Cloud Vault Cross-Platform CLI & MCP Guide (macOS & Windows — No Go Required)

Use the prebuilt standalone binary inside `build/bin/` to search, recommend, read, and extract files from the encrypted CloudCode Vault without installing Go or opening the desktop GUI:

- **macOS (Apple Silicon M1/M2/M3/M4):** `./build/bin/cloudcode-vault-macos-arm64`
- **macOS (Intel):** `./build/bin/cloudcode-vault-macos-amd64`
- **Windows (64-bit):** `.\build\bin\cloudcode-vault-windows-amd64.exe`

## First-Time Permission on macOS (One-Time Only)

```bash
chmod +x ./build/bin/cloudcode-vault-macos-*
xattr -dr com.apple.quarantine ./build/bin/cloudcode-vault-macos-*
```

## CLI Commands (Direct Agent / Terminal Use)

```bash
# Check indexed packs & file counts
./build/bin/cloudcode-vault-macos-arm64 status

# Fast topic recommendation (guides, reference images, scripts/assets)
./build/bin/cloudcode-vault-macos-arm64 recommend "anime fire vfx"

# Search indexed files (optional --ext, --source, --limit)
./build/bin/cloudcode-vault-macos-arm64 search --ext md --source VFX "SKILL"

# Read a guide or Luau script directly (zero bulk download)
./build/bin/cloudcode-vault-macos-arm64 read "VFX-Designer-v2.0/VFX-Designer/vfx-designer/SKILL.md"

# Extract a single asset/image/script to local cache
./build/bin/cloudcode-vault-macos-arm64 extract "VFX-Designer-v2.0/VFX-Designer/vfx-designer/SKILL.md"
```

## Native MCP Server Mode (Antigravity / Claude / Cursor)

Run the same binary with `--mcp` to expose `cloud_vault_status`, `cloud_vault_recommend`, `cloud_vault_search`, `cloud_vault_list`, `cloud_vault_read`, `cloud_vault_image`, and `cloud_vault_extract` over stdio JSON-RPC 2.0:

```json
{
  "mcpServers": {
    "cloudcode-vault": {
      "command": "/ABSOLUTE/PATH/TO/build/bin/cloudcode-vault-macos-arm64",
      "args": ["--mcp"]
    }
  }
}
```
