package main

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/cloudvault"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/localvault"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/skills"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/sysbridge"
)

const (
	vaultServerName  = "cloudcode-vault"
	skillsServerName = "cloudcode-skills"
	systemServerName = "cloudcode-system"
)

func builtinVaultTools() []mcp.ToolInfo {
	return []mcp.ToolInfo{
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_status",
			Description: "Inspect connected pCloud public links, indexed file counts (zero bulk download), and cache status.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_recommend",
			Description: "Fast topic matcher (TR/EN) that recommends the most relevant Cloud Vault guides (.md), reference renders/icons (.png/.jpg), and 3D assets/scripts (.glb/.luau) for a user request.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query": map[string]any{"type": "string", "description": "User goal or keywords (e.g. 'stud voxel house', 'UI coin icon', 'racing map')"},
					"limit": map[string]any{"type": "number", "description": "Max items per category (default 6)"},
				},
				"required": []string{"query"},
			},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_search",
			Description: "Search all indexed Cloud Vault files by keyword, optional file extension (md, png, svg, glb, luau, py), or source name.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query":  map[string]any{"type": "string", "description": "Search terms"},
					"ext":    map[string]any{"type": "string", "description": "Optional extension filter without dot (e.g. md, png, glb, luau)"},
					"source": map[string]any{"type": "string", "description": "Optional source label filter"},
					"limit":  map[string]any{"type": "number", "description": "Max results (default 30)"},
				},
			},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_list",
			Description: "Browse folders and files inside the Cloud Vault under an optional path prefix.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"prefix": map[string]any{"type": "string", "description": "Optional folder path prefix"},
					"limit":  map[string]any{"type": "number", "description": "Max items (default 50)"},
				},
			},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_read",
			Description: "Stream and read a single text, Markdown guide, JSON, Luau, or Python file directly from the Cloud Vault (zero bulk download).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path":      map[string]any{"type": "string", "description": "Vault path returned by cloud_vault_search, cloud_vault_list, or cloud_vault_recommend"},
					"max_chars": map[string]any{"type": "number", "description": "Max characters to return (default 24000)"},
				},
				"required": []string{"path"},
			},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_image",
			Description: "Stream a reference image or UI icon (.png/.jpg/.webp/.gif) from the Cloud Vault and attach it visually so you can see it.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": map[string]any{"type": "string", "description": "Image path from the Cloud Vault"},
				},
				"required": []string{"path"},
			},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_extract",
			Description: "Extract a single 3D model (.glb/.fbx/.blend), icon, or script from the Cloud Vault to the local cache folder and return its file path.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": map[string]any{"type": "string", "description": "Vault file path to extract"},
				},
				"required": []string{"path"},
			},
		},
		{
			Server:      vaultServerName,
			Name:        "cloud_vault_manage",
			Description: "Manage Cloud Vault pCloud and MEGA.nz share links: refresh index, add_url, or remove_url.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"action": map[string]any{"type": "string", "description": "refresh, add_url, or remove_url"},
					"url":    map[string]any{"type": "string", "description": "pCloud public share URL for add_url/remove_url"},
				},
				"required": []string{"action"},
			},
		},
	}
}

func builtinSkillTools() []mcp.ToolInfo {
	return []mcp.ToolInfo{
		{
			Server:      skillsServerName,
			Name:        "skill_list",
			Description: "List all local CloudCode Markdown skill guides (.md) available in the configured skills folder.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			Server:      skillsServerName,
			Name:        "skill_search",
			Description: "Search local CloudCode Markdown skills by keyword to find the right modeling, UI, Luau, or animation guide.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query": map[string]any{"type": "string", "description": "Search keywords"},
				},
				"required": []string{"query"},
			},
		},
		{
			Server:      skillsServerName,
			Name:        "skill_read",
			Description: "Read the full Markdown content of a local CloudCode skill file (e.g. 'studio3d-pro-modeling.md', 'stud-modeling-basics.md').",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"filename": map[string]any{"type": "string", "description": "Skill filename (e.g. studio3d-pro-modeling.md)"},
				},
				"required": []string{"filename"},
			},
		},
	}
}

func builtinSystemTools() []mcp.ToolInfo {
	return []mcp.ToolInfo{
		{
			Server:      systemServerName,
			Name:        "local_vault_save",
			Description: "Save a reusable 3D model spec (JSON), Luau script, project plan, or note into the persistent Local Vault.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"id":      map[string]any{"type": "string", "description": "Optional stable slug id"},
					"title":   map[string]any{"type": "string", "description": "Human-readable title"},
					"kind":    map[string]any{"type": "string", "description": "model3d, script, plan, or note"},
					"tags":    map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
					"summary": map[string]any{"type": "string", "description": "Optional short summary"},
					"content": map[string]any{"type": "string", "description": "Full JSON/code/markdown body"},
				},
				"required": []string{"title", "content"},
			},
		},
		{
			Server:      systemServerName,
			Name:        "local_vault_search",
			Description: "List or search saved 3D models, scripts, plans, and notes in the persistent Local Vault.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query": map[string]any{"type": "string", "description": "Optional search terms"},
					"kind":  map[string]any{"type": "string", "description": "Optional filter: model3d, script, plan, note"},
					"limit": map[string]any{"type": "number", "description": "Max items (default 40)"},
				},
			},
		},
		{
			Server:      systemServerName,
			Name:        "local_vault_read",
			Description: "Read the full saved content of a Local Vault item by ID.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"id": map[string]any{"type": "string", "description": "Local Vault item ID"},
				},
				"required": []string{"id"},
			},
		},
		{
			Server:      systemServerName,
			Name:        "local_vault_delete",
			Description: "Delete an item from the Local Vault by ID.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"id": map[string]any{"type": "string", "description": "Local Vault item ID"},
				},
				"required": []string{"id"},
			},
		},
		{
			Server:      systemServerName,
			Name:        "checkpoint_save",
			Description: "Save a durable named JSON checkpoint of project or 3D scene state before risky edits.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"name": map[string]any{"type": "string", "description": "Checkpoint label"},
					"note": map[string]any{"type": "string", "description": "Optional note"},
					"data": map[string]any{"type": "object", "description": "Arbitrary JSON state object"},
				},
				"required": []string{"name"},
			},
		},
		{
			Server:      systemServerName,
			Name:        "checkpoint_list",
			Description: "List saved durable checkpoints newest first.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"limit": map[string]any{"type": "number", "description": "Max items (default 30)"},
				},
			},
		},
		{
			Server:      systemServerName,
			Name:        "checkpoint_load",
			Description: "Load a saved checkpoint by ID or name.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"id": map[string]any{"type": "string", "description": "Checkpoint ID or name"},
				},
				"required": []string{"id"},
			},
		},
		{
			Server:      systemServerName,
			Name:        "webfetch_roblox",
			Description: "Fetch clean plain-text documentation from allowlisted Roblox sites only (devforum.roblox.com, create.roblox.com).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"url":       map[string]any{"type": "string", "description": "HTTPS URL on devforum.roblox.com or create.roblox.com"},
					"max_chars": map[string]any{"type": "number", "description": "Max chars (default 14000)"},
				},
				"required": []string{"url"},
			},
		},
		{
			Server:      systemServerName,
			Name:        "studio3d_convert",
			Description: "Convert a local .glb file (or glb_base64) into a real binary .blend or .fbx using local headless Blender when installed.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"input_path": map[string]any{"type": "string", "description": "Local path to a .glb file"},
					"glb_base64": map[string]any{"type": "string", "description": "Optional base64 GLB payload if input_path is omitted"},
					"format":     map[string]any{"type": "string", "description": "Target format: blend or fbx"},
					"filename":   map[string]any{"type": "string", "description": "Output filename without extension"},
				},
				"required": []string{"format"},
			},
		},
	}
}

// ListBuiltinServers implements bridge.BuiltinToolProvider.
func (a *App) ListBuiltinServers() []mcp.ServerStatus {
	s3dTools := builtinStudio3DTools()
	vaultTools := builtinVaultTools()
	skillTools := builtinSkillTools()
	sysTools := builtinSystemTools()
	servers := []mcp.ServerStatus{
		{
			Name:      studio3DServerName,
			Enabled:   true,
			Running:   true,
			ToolCount: len(s3dTools),
			Command:   "builtin://cloudcode-3d-studio",
		},
		{
			Name:      vaultServerName,
			Enabled:   true,
			Running:   true,
			ToolCount: len(vaultTools),
			Command:   "builtin://cloudcode-cloud-vault",
		},
		{
			Name:      skillsServerName,
			Enabled:   true,
			Running:   true,
			ToolCount: len(skillTools),
			Command:   "builtin://cloudcode-skills",
		},
		{
			Name:      systemServerName,
			Enabled:   true,
			Running:   true,
			ToolCount: len(sysTools),
			Command:   "builtin://cloudcode-system",
		},
	}
	if a.CloudAgentEnabled() {
		servers = append(servers, mcp.ServerStatus{
			Name:      agentServerName,
			Enabled:   true,
			Running:   true,
			ToolCount: len(builtinAgentTools()),
			Command:   "builtin://cloudcode-agent",
		})
	}
	return servers
}

// ListBuiltinTools implements bridge.BuiltinToolProvider.
func (a *App) ListBuiltinTools() []mcp.ToolInfo {
	all := make([]mcp.ToolInfo, 0, 48)
	all = append(all, builtinStudio3DTools()...)
	all = append(all, builtinVaultTools()...)
	all = append(all, builtinSkillTools()...)
	all = append(all, builtinSystemTools()...)
	if a.CloudAgentEnabled() {
		all = append(all, builtinAgentTools()...)
	}
	return all
}

func builtinToolServer(toolName string) string {
	t := strings.TrimSpace(toolName)
	if isStudio3DTool(t) {
		return studio3DServerName
	}
	if isAgentTool(t) {
		return agentServerName
	}
	switch t {
	case "cloud_vault_status", "cloud_vault_recommend", "cloud_vault_search", "cloud_vault_list",
		"cloud_vault_read", "cloud_vault_image", "cloud_vault_extract", "cloud_vault_manage":
		return vaultServerName
	case "skill_list", "skill_search", "skill_read":
		return skillsServerName
	case "local_vault_save", "local_vault_search", "local_vault_read", "local_vault_delete",
		"checkpoint_save", "checkpoint_list", "checkpoint_load", "webfetch_roblox", "studio3d_convert":
		return systemServerName
	default:
		return ""
	}
}

// HasBuiltinTool implements bridge.BuiltinToolProvider.
func (a *App) HasBuiltinTool(serverName, toolName string) bool {
	targetSrv := builtinToolServer(toolName)
	if targetSrv == "" {
		return false
	}
	srv := strings.TrimSpace(serverName)
	if srv != "" && !strings.EqualFold(srv, targetSrv) {
		return false
	}
	return true
}

// CallBuiltinTool implements bridge.BuiltinToolProvider across all built-in servers.
func (a *App) CallBuiltinTool(ctx context.Context, serverName, toolName string, args map[string]any) mcp.CallToolResult {
	started := time.Now()
	tool := strings.TrimSpace(toolName)
	if args == nil {
		args = map[string]any{}
	}

	targetSrv := builtinToolServer(tool)
	if targetSrv == "" {
		return mcp.CallToolResult{
			OK:         false,
			Server:     serverName,
			Tool:       tool,
			DurationMs: time.Since(started).Milliseconds(),
			Error:      fmt.Sprintf("unknown built-in tool %q", tool),
		}
	}

	switch targetSrv {
	case studio3DServerName:
		return a.callStudio3DTool(ctx, tool, args, started)
	case agentServerName:
		return a.callAgentTool(ctx, tool, args, started)
	case vaultServerName:
		return a.callVaultTool(ctx, tool, args, started)
	case skillsServerName:
		return a.callSkillTool(tool, args, started)
	case systemServerName:
		return a.callSystemTool(ctx, tool, args, started)
	default:
		return mcp.CallToolResult{OK: false, Tool: tool, Error: "unhandled built-in server"}
	}
}

func mcpJSONResult(server, tool string, payload any, started time.Time) mcp.CallToolResult {
	pretty, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return mcpErrorResult(server, tool, err.Error(), started)
	}
	return mcp.CallToolResult{
		OK:         true,
		Server:     server,
		Tool:       tool,
		DurationMs: time.Since(started).Milliseconds(),
		Output: map[string]any{
			"content": []map[string]any{
				{"type": "text", "text": string(pretty)},
			},
			"isError": false,
		},
	}
}

func mcpTextResult(server, tool, text string, started time.Time) mcp.CallToolResult {
	return mcp.CallToolResult{
		OK:         true,
		Server:     server,
		Tool:       tool,
		DurationMs: time.Since(started).Milliseconds(),
		Output: map[string]any{
			"content": []map[string]any{
				{"type": "text", "text": text},
			},
			"isError": false,
		},
	}
}

func mcpErrorResult(server, tool, errMsg string, started time.Time) mcp.CallToolResult {
	return mcp.CallToolResult{
		OK:         false,
		Server:     server,
		Tool:       tool,
		DurationMs: time.Since(started).Milliseconds(),
		Error:      errMsg,
	}
}

func (a *App) callVaultTool(ctx context.Context, tool string, args map[string]any, started time.Time) mcp.CallToolResult {
	mgr := a.ensureCloudVault()
	switch tool {
	case "cloud_vault_status":
		st := mgr.Status()
		if st.ConfiguredURLs > 0 && !st.Indexed && !st.Indexing {
			if fresh, err := mgr.EnsureIndex(ctx, false); err == nil {
				st = fresh
			}
		}
		return mcpJSONResult(vaultServerName, tool, st, started)

	case "cloud_vault_recommend":
		query := argString(args, "query")
		if query == "" {
			return mcpErrorResult(vaultServerName, tool, "query is required", started)
		}
		limit := argInt(args, "limit", 6)
		rec, err := mgr.Recommend(ctx, query, limit)
		if err != nil {
			return mcpErrorResult(vaultServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(vaultServerName, tool, rec, started)

	case "cloud_vault_search":
		query := argString(args, "query")
		ext := argString(args, "ext")
		source := argString(args, "source")
		limit := argInt(args, "limit", 30)
		res, err := mgr.Search(ctx, query, ext, source, limit)
		if err != nil {
			return mcpErrorResult(vaultServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(vaultServerName, tool, map[string]any{
			"count":   len(res),
			"entries": res,
		}, started)

	case "cloud_vault_list":
		prefix := argString(args, "prefix")
		limit := argInt(args, "limit", 50)
		files, folders, err := mgr.List(ctx, prefix, limit)
		if err != nil {
			return mcpErrorResult(vaultServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(vaultServerName, tool, map[string]any{
			"prefix":  prefix,
			"folders": folders,
			"files":   files,
		}, started)

	case "cloud_vault_read":
		target := argString(args, "path")
		maxChars := argInt(args, "max_chars", 24000)
		res, err := mgr.ReadText(ctx, target, maxChars)
		if err != nil {
			return mcpErrorResult(vaultServerName, tool, err.Error(), started)
		}
		header := fmt.Sprintf("# Cloud Vault File: %s (%d bytes)\n\n", res.Path, res.Size)
		if res.Truncated {
			header += "(truncated)\n\n"
		}
		return mcpTextResult(vaultServerName, tool, header+res.Content, started)

	case "cloud_vault_image":
		target := argString(args, "path")
		res, err := mgr.ReadImage(ctx, target)
		if err != nil {
			return mcpErrorResult(vaultServerName, tool, err.Error(), started)
		}
		return mcp.CallToolResult{
			OK:         true,
			Server:     vaultServerName,
			Tool:       tool,
			DurationMs: time.Since(started).Milliseconds(),
			Output: map[string]any{
				"content": []map[string]any{
					{
						"type": "text",
						"text": fmt.Sprintf("Cloud Vault image: %s (%s, %d bytes)", res.Path, res.MIME, res.Size),
					},
					{
						"type":     "image",
						"data":     res.Base64,
						"mimeType": res.MIME,
					},
				},
				"isError": false,
			},
		}

	case "cloud_vault_extract":
		target := argString(args, "path")
		res, err := mgr.Extract(ctx, target)
		if err != nil {
			return mcpErrorResult(vaultServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(vaultServerName, tool, res, started)

	case "cloud_vault_manage":
		action := strings.ToLower(argString(args, "action"))
		rawURL := argString(args, "url")
		switch action {
		case "refresh":
			st, err := mgr.EnsureIndex(ctx, true)
			if err != nil {
				return mcpErrorResult(vaultServerName, tool, err.Error(), started)
			}
			return mcpJSONResult(vaultServerName, tool, st, started)
		case "add_url":
			res := a.AddCloudVaultURL(rawURL)
			if !res.OK {
				return mcpErrorResult(vaultServerName, tool, res.Error, started)
			}
			return mcpJSONResult(vaultServerName, tool, a.GetCloudVaultStatus(), started)
		case "remove_url":
			res := a.RemoveCloudVaultURL(rawURL)
			if !res.OK {
				return mcpErrorResult(vaultServerName, tool, res.Error, started)
			}
			return mcpJSONResult(vaultServerName, tool, a.GetCloudVaultStatus(), started)
		default:
			return mcpErrorResult(vaultServerName, tool, "action must be refresh, add_url, or remove_url", started)
		}
	}
	return mcpErrorResult(vaultServerName, tool, "unhandled cloud vault tool", started)
}

func (a *App) callSkillTool(tool string, args map[string]any, started time.Time) mcp.CallToolResult {
	dir := a.skillsDir()
	switch tool {
	case "skill_list":
		items, err := skills.ListSkills(dir)
		if err != nil {
			return mcpErrorResult(skillsServerName, tool, err.Error(), started)
		}
		type summary struct {
			Name      string `json:"name"`
			Filename  string `json:"filename"`
			SizeBytes int64  `json:"sizeBytes"`
			Preview   string `json:"preview"`
		}
		out := make([]summary, len(items))
		for i, it := range items {
			out[i] = summary{Name: it.Name, Filename: it.Filename, SizeBytes: it.SizeBytes, Preview: it.Preview}
		}
		return mcpJSONResult(skillsServerName, tool, map[string]any{"count": len(out), "skills": out}, started)

	case "skill_search":
		q := strings.ToLower(argString(args, "query"))
		terms := strings.Fields(q)
		items, err := skills.ListSkills(dir)
		if err != nil {
			return mcpErrorResult(skillsServerName, tool, err.Error(), started)
		}
		type hit struct {
			Name     string `json:"name"`
			Filename string `json:"filename"`
			Preview  string `json:"preview"`
		}
		hits := make([]hit, 0)
		for _, it := range items {
			hay := strings.ToLower(it.Name + " " + it.Filename + " " + it.Content)
			matched := true
			for _, term := range terms {
				if !strings.Contains(hay, term) {
					matched = false
					break
				}
			}
			if matched {
				hits = append(hits, hit{Name: it.Name, Filename: it.Filename, Preview: it.Preview})
			}
		}
		return mcpJSONResult(skillsServerName, tool, map[string]any{"query": q, "matches": hits}, started)

	case "skill_read":
		filename := argString(args, "filename")
		if filename == "" {
			return mcpErrorResult(skillsServerName, tool, "filename is required", started)
		}
		if !strings.HasSuffix(strings.ToLower(filename), ".md") {
			filename += ".md"
		}
		item, err := skills.ReadSkill(dir, filename)
		if err != nil {
			return mcpErrorResult(skillsServerName, tool, err.Error(), started)
		}
		return mcpTextResult(skillsServerName, tool, item.Content, started)
	}
	return mcpErrorResult(skillsServerName, tool, "unhandled skill tool", started)
}

func (a *App) callSystemTool(ctx context.Context, tool string, args map[string]any, started time.Time) mcp.CallToolResult {
	store := a.ensureLocalVault()
	switch tool {
	case "local_vault_save":
		item, err := store.SaveItem(
			argString(args, "id"),
			argString(args, "title"),
			argString(args, "kind"),
			argStringSlice(args, "tags"),
			argString(args, "summary"),
			argString(args, "content"),
		)
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, item, started)

	case "local_vault_search":
		items, err := store.SearchItems(argString(args, "query"), argString(args, "kind"), argInt(args, "limit", 40))
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, map[string]any{"count": len(items), "items": items}, started)

	case "local_vault_read":
		item, err := store.ReadItem(argString(args, "id"))
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, item, started)

	case "local_vault_delete":
		if err := store.DeleteItem(argString(args, "id")); err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, map[string]any{"deleted": true, "id": argString(args, "id")}, started)

	case "checkpoint_save":
		dataMap, _ := args["data"].(map[string]any)
		cp, err := store.SaveCheckpoint(argString(args, "name"), argString(args, "note"), dataMap)
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, cp, started)

	case "checkpoint_list":
		list, err := store.ListCheckpoints(argInt(args, "limit", 30))
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, map[string]any{"count": len(list), "checkpoints": list}, started)

	case "checkpoint_load":
		cp, err := store.LoadCheckpoint(argString(args, "id"))
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpJSONResult(systemServerName, tool, cp, started)

	case "webfetch_roblox":
		res, err := sysbridge.FetchRobloxDoc(ctx, argString(args, "url"), argInt(args, "max_chars", 14000))
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		return mcpTextResult(systemServerName, tool, fmt.Sprintf("URL: %s\n\n%s", res.URL, res.Content), started)

	case "studio3d_convert":
		a.mu.RLock()
		blenderOverride := a.cfg.BlenderPath
		a.mu.RUnlock()
		outDir := filepath.Join(a.appDataDir(), "exports")
		res, err := sysbridge.ConvertGLBWithBlender(
			ctx,
			blenderOverride,
			argString(args, "input_path"),
			argString(args, "glb_base64"),
			argString(args, "format"),
			argString(args, "filename"),
			outDir,
		)
		if err != nil {
			return mcpErrorResult(systemServerName, tool, err.Error(), started)
		}
		if !res.OK {
			errMsg := res.Message
			if errMsg == "" {
				errMsg = "blender conversion failed"
			}
			return mcpErrorResult(systemServerName, tool, errMsg, started)
		}
		return mcpJSONResult(systemServerName, tool, res, started)
	}
	return mcpErrorResult(systemServerName, tool, "unhandled system tool", started)
}

func (a *App) appDataDir() string {
	a.mu.RLock()
	cfgPath := a.cfgPath
	a.mu.RUnlock()
	// A bundled data/ directory next to the executable (root-exe layout) wins;
	// production builds keep their data beside config.json.
	if dir := appDataRoot(cfgPath); dir != "." {
		return dir
	}
	if strings.TrimSpace(cfgPath) != "" {
		return filepath.Dir(cfgPath)
	}
	return filepath.Dir(config.DefaultConfigPath())
}

func (a *App) ensureCloudVault() *cloudvault.Manager {
	a.mu.RLock()
	cfgPath := a.cfgPath
	cloudVaultURLs := a.cfg.CloudVaultURLs
	a.mu.RUnlock()

	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cloudVault == nil {
		cacheDir := filepath.Join(appDataRoot(cfgPath), "cache")
		mgr := cloudvault.NewManager(cacheDir, nil)
		mgr.SetSources(cloudvault.DefaultPackURLs(), cloudVaultURLs)
		a.cloudVault = mgr
	}
	return a.cloudVault
}

func (a *App) ensureLocalVault() *localvault.Store {
	a.mu.RLock()
	cfgPath := a.cfgPath
	a.mu.RUnlock()

	a.mu.Lock()
	defer a.mu.Unlock()
	if a.localVault == nil {
		a.localVault = localvault.NewStore(appDataRoot(cfgPath))
	}
	return a.localVault
}

// --- Wails Desktop UI Bindings for Cloud Vault & Local Vault ---

// GetCloudVaultStatus returns current Cloud Vault sources and index stats for the desktop UI.
func (a *App) GetCloudVaultStatus() cloudvault.Status {
	mgr := a.ensureCloudVault()
	st := mgr.Status()
	if st.ConfiguredURLs > 0 && !st.Indexed && !st.Indexing {
		go func() {
			bgCtx, cancel := context.WithTimeout(context.Background(), 75*time.Second)
			defer cancel()
			_, _ = mgr.EnsureIndex(bgCtx, false)
		}()
	}
	return st
}

// RefreshCloudVault re-indexes all configured pCloud links on demand.
func (a *App) RefreshCloudVault() cloudvault.Status {
	mgr := a.ensureCloudVault()
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	st, err := mgr.EnsureIndex(ctx, true)
	if err != nil && a.logger != nil {
		a.logger.Warn("vault", fmt.Sprintf("cloud vault refresh warning: %v", err))
	} else if a.logger != nil {
		a.logger.Info("vault", fmt.Sprintf("cloud vault indexed %d files across %d source(s)", st.TotalFiles, len(st.Sources)))
	}
	return st
}

// SearchCloudVault queries the indexed Cloud Vault files from the desktop UI.
func (a *App) SearchCloudVault(query, ext string, limit int) []cloudvault.Entry {
	mgr := a.ensureCloudVault()
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	res, err := mgr.Search(ctx, query, ext, "", limit)
	if err != nil || res == nil {
		return []cloudvault.Entry{}
	}
	return res
}

// AddCloudVaultURL validates, saves, and registers a new pCloud or MEGA.nz public link URL.
func (a *App) AddCloudVaultURL(rawURL string) ActionResult {
	if _, _, _, _, err := cloudvault.ParseVaultURL(rawURL); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}
	if a.ensureCloudVault().IsManagedURL(rawURL) {
		return ActionResult{OK: true, Message: "Cloud Vault pack is already built in"}
	}
	a.vaultCfgMu.Lock()
	defer a.vaultCfgMu.Unlock()
	cfg := a.GetConfig()
	cfg.CloudVaultURLs = cloudvault.DedupeURLs(append(cfg.CloudVaultURLs, strings.TrimSpace(rawURL)))
	res := a.SaveConfig(cfg)
	if !res.OK {
		return res
	}
	return ActionResult{OK: true, Message: "Cloud Vault link added"}
}

// RemoveCloudVaultURL removes a user-configured public link URL and persists config.
func (a *App) RemoveCloudVaultURL(rawURL string) ActionResult {
	target := strings.TrimSpace(rawURL)
	if target == "" {
		return ActionResult{OK: false, Error: "Built-in Cloud Vault packs cannot be removed"}
	}
	if a.ensureCloudVault().IsManagedURL(target) {
		return ActionResult{OK: false, Error: "Built-in Cloud Vault packs cannot be removed"}
	}
	a.vaultCfgMu.Lock()
	defer a.vaultCfgMu.Unlock()
	cfg := a.GetConfig()
	next := make([]string, 0, len(cfg.CloudVaultURLs))
	removed := false
	for _, u := range cfg.CloudVaultURLs {
		if strings.EqualFold(strings.TrimSpace(u), target) {
			removed = true
			continue
		}
		next = append(next, u)
	}
	if !removed {
		return ActionResult{OK: false, Error: "URL not found in Cloud Vault config"}
	}
	cfg.CloudVaultURLs = next
	res := a.SaveConfig(cfg)
	if !res.OK {
		return res
	}
	return ActionResult{OK: true, Message: "Cloud Vault link removed"}
}

// ListLocalVault returns local saved 3D models, scripts, plans, and notes for the desktop UI.
func (a *App) ListLocalVault(query string) []localvault.ItemMeta {
	items, err := a.ensureLocalVault().SearchItems(query, "", 100)
	if err != nil || items == nil {
		return []localvault.ItemMeta{}
	}
	return items
}

// ListCheckpoints returns the newest local-vault checkpoints for the desktop
// UI (Spotlight search & Dynamic Island undo list).
func (a *App) ListCheckpoints(limit int) []localvault.CheckpointMeta {
	if limit <= 0 || limit > 200 {
		limit = 40
	}
	cps, err := a.ensureLocalVault().ListCheckpoints(limit)
	if err != nil || cps == nil {
		return []localvault.CheckpointMeta{}
	}
	return cps
}

// ReadSkill reads a single skill file's full content (Quick Look preview).
func (a *App) ReadSkill(filename string) skills.SkillItem {
	item, err := skills.ReadSkill(a.skillsDir(), filename)
	if err != nil {
		return skills.SkillItem{}
	}
	return item
}

// DeleteLocalVaultItem removes a local vault item by ID from the desktop UI.
func (a *App) DeleteLocalVaultItem(id string) ActionResult {
	if err := a.ensureLocalVault().DeleteItem(id); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}
	return ActionResult{OK: true, Message: "Local Vault item deleted"}
}

func argString(args map[string]any, key string) string {
	v, ok := args[key]
	if !ok || v == nil {
		return ""
	}
	if s, isStr := v.(string); isStr {
		return strings.TrimSpace(s)
	}
	return strings.TrimSpace(fmt.Sprint(v))
}

func argInt(args map[string]any, key string, fallback int) int {
	v, ok := args[key]
	if !ok || v == nil {
		return fallback
	}
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	default:
		return fallback
	}
}

func argStringSlice(args map[string]any, key string) []string {
	raw, ok := args[key]
	if !ok || raw == nil {
		return []string{}
	}
	if list, isSlice := raw.([]any); isSlice {
		out := make([]string, 0, len(list))
		for _, item := range list {
			if s := strings.TrimSpace(fmt.Sprint(item)); s != "" {
				out = append(out, s)
			}
		}
		return out
	}
	if list, isStrSlice := raw.([]string); isStrSlice {
		return list
	}
	return []string{}
}
