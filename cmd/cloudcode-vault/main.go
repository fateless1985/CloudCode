package main

import (
	"bufio"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/cloudvault"
)

const toolVersion = "1.0.0"

func newVaultManager(cacheOverride string) *cloudvault.Manager {
	cacheDir := strings.TrimSpace(cacheOverride)
	if cacheDir == "" {
		if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
			cacheDir = filepath.Join(cfgDir, "CloudCodeDesktopOSS", "cache")
		} else {
			cacheDir = filepath.Join(".", "cache")
		}
	}
	mgr := cloudvault.NewManager(cacheDir, nil)
	mgr.SetSources(cloudvault.DefaultPackURLs(), nil)
	return mgr
}

func printJSON(v any) {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

func printUsage() {
	fmt.Fprintf(os.Stderr, `cloudcode-vault v%s — Cross-platform CloudCode Vault CLI & stdio MCP server

Usage:
  cloudcode-vault [--cache-dir DIR] <command> [flags]
  cloudcode-vault --mcp [--cache-dir DIR]

Commands:
  status                                        Show indexed pack counts (redacted)
  refresh                                       Force refresh encrypted vault index
  recommend [--limit 6] <query>                 Recommend top guides, images, and assets
  search [--ext md] [--source VFX] [--limit 20] <query>
                                                Search all indexed vault files
  list [--limit 50] [prefix]                    List folders and files under prefix
  read [--max-chars 24000] <path>               Stream and print a text/code/guide file
  extract <path>                                Extract a single file to local cache and print path
  --mcp                                         Run as a stdio JSON-RPC 2.0 MCP server
`, toolVersion)
}

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string, stdin io.Reader, stdout io.Writer) error {
	var cacheDir string
	var mcpMode bool
	var filtered []string

	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--mcp":
			mcpMode = true
		case "--cache-dir":
			if i+1 >= len(args) {
				return fmt.Errorf("--cache-dir requires a path")
			}
			cacheDir = args[i+1]
			i++
		case "-h", "--help", "help":
			printUsage()
			return nil
		default:
			filtered = append(filtered, args[i])
		}
	}

	mgr := newVaultManager(cacheDir)
	if mcpMode {
		return runStdioMCP(mgr, stdin, stdout)
	}
	if len(filtered) == 0 {
		printUsage()
		return nil
	}

	cmd := strings.ToLower(strings.TrimSpace(filtered[0]))
	rest := filtered[1:]

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	switch cmd {
	case "status":
		st := mgr.Status()
		if st.ConfiguredURLs > 0 && !st.Indexed {
			if fresh, err := mgr.EnsureIndex(ctx, false); err == nil {
				st = fresh
			}
		}
		printJSON(st)
		return nil

	case "refresh":
		st, err := mgr.EnsureIndex(ctx, true)
		if err != nil {
			return err
		}
		printJSON(st)
		return nil

	case "recommend":
		fs := flag.NewFlagSet("recommend", flag.ContinueOnError)
		limit := fs.Int("limit", 6, "max items per category")
		if err := fs.Parse(rest); err != nil {
			return err
		}
		q := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if q == "" {
			return fmt.Errorf("recommend requires a query")
		}
		rec, err := mgr.Recommend(ctx, q, *limit)
		if err != nil {
			return err
		}
		printJSON(rec)
		return nil

	case "search":
		fs := flag.NewFlagSet("search", flag.ContinueOnError)
		ext := fs.String("ext", "", "optional extension filter (e.g. md, png, luau)")
		source := fs.String("source", "", "optional source filter")
		limit := fs.Int("limit", 25, "max results")
		if err := fs.Parse(rest); err != nil {
			return err
		}
		q := strings.TrimSpace(strings.Join(fs.Args(), " "))
		entries, err := mgr.Search(ctx, q, *ext, *source, *limit)
		if err != nil {
			return err
		}
		printJSON(map[string]any{
			"count":   len(entries),
			"entries": entries,
		})
		return nil

	case "list":
		fs := flag.NewFlagSet("list", flag.ContinueOnError)
		limit := fs.Int("limit", 50, "max items")
		if err := fs.Parse(rest); err != nil {
			return err
		}
		prefix := strings.TrimSpace(strings.Join(fs.Args(), " "))
		files, folders, err := mgr.List(ctx, prefix, *limit)
		if err != nil {
			return err
		}
		printJSON(map[string]any{
			"prefix":  prefix,
			"folders": folders,
			"files":   files,
		})
		return nil

	case "read":
		fs := flag.NewFlagSet("read", flag.ContinueOnError)
		maxChars := fs.Int("max-chars", 24000, "max characters to output")
		if err := fs.Parse(rest); err != nil {
			return err
		}
		target := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if target == "" {
			return fmt.Errorf("read requires a vault file path")
		}
		res, err := mgr.ReadText(ctx, target, *maxChars)
		if err != nil {
			return err
		}
		fmt.Fprintf(stdout, "# Cloud Vault File: %s (%d bytes)\n\n%s\n", res.Path, res.Size, res.Content)
		return nil

	case "extract":
		target := strings.TrimSpace(strings.Join(rest, " "))
		if target == "" {
			return fmt.Errorf("extract requires a vault file path")
		}
		res, err := mgr.Extract(ctx, target)
		if err != nil {
			return err
		}
		printJSON(res)
		return nil

	default:
		return fmt.Errorf("unknown command %q (use --help)", cmd)
	}
}

// --- Minimal Stdio JSON-RPC 2.0 MCP Server ---

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func mcpToolSpecs() []map[string]any {
	return []map[string]any{
		{
			"name":        "cloud_vault_status",
			"description": "Inspect connected Cloud Vault packs and indexed file counts.",
			"inputSchema": map[string]any{"type": "object", "properties": map[string]any{}},
		},
		{
			"name":        "cloud_vault_recommend",
			"description": "Recommend the most relevant Cloud Vault guides (.md), reference images, and scripts/assets for a query.",
			"inputSchema": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query": map[string]any{"type": "string"},
					"limit": map[string]any{"type": "number"},
				},
				"required": []string{"query"},
			},
		},
		{
			"name":        "cloud_vault_search",
			"description": "Search all indexed Cloud Vault files by keyword, extension, or source label.",
			"inputSchema": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query":  map[string]any{"type": "string"},
					"ext":    map[string]any{"type": "string"},
					"source": map[string]any{"type": "string"},
					"limit":  map[string]any{"type": "number"},
				},
			},
		},
		{
			"name":        "cloud_vault_list",
			"description": "Browse folders and files inside the Cloud Vault under an optional prefix.",
			"inputSchema": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"prefix": map[string]any{"type": "string"},
					"limit":  map[string]any{"type": "number"},
				},
			},
		},
		{
			"name":        "cloud_vault_read",
			"description": "Stream and read a single Markdown guide, Luau script, JSON, or text file from the Cloud Vault.",
			"inputSchema": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path":      map[string]any{"type": "string"},
					"max_chars": map[string]any{"type": "number"},
				},
				"required": []string{"path"},
			},
		},
		{
			"name":        "cloud_vault_image",
			"description": "Stream a reference image or UI icon from the Cloud Vault.",
			"inputSchema": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": map[string]any{"type": "string"},
				},
				"required": []string{"path"},
			},
		},
		{
			"name":        "cloud_vault_extract",
			"description": "Extract a single file from the Cloud Vault to the local cache directory.",
			"inputSchema": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": map[string]any{"type": "string"},
				},
				"required": []string{"path"},
			},
		},
	}
}

func runStdioMCP(mgr *cloudvault.Manager, stdin io.Reader, stdout io.Writer) error {
	scanner := bufio.NewScanner(stdin)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	enc := json.NewEncoder(stdout)
	enc.SetEscapeHTML(false)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var req rpcRequest
		if err := json.Unmarshal([]byte(line), &req); err != nil {
			_ = enc.Encode(rpcResponse{
				JSONRPC: "2.0",
				Error:   &rpcError{Code: -32700, Message: "parse error"},
			})
			continue
		}
		if len(req.ID) == 0 && strings.HasPrefix(req.Method, "notifications/") {
			continue
		}

		resp := handleMCPRequest(mgr, req)
		if len(req.ID) > 0 {
			_ = enc.Encode(resp)
		}
	}
	return scanner.Err()
}

func handleMCPRequest(mgr *cloudvault.Manager, req rpcRequest) rpcResponse {
	resp := rpcResponse{JSONRPC: "2.0", ID: req.ID}
	switch req.Method {
	case "initialize":
		resp.Result = map[string]any{
			"protocolVersion": "2024-11-05",
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "cloudcode-vault", "version": toolVersion},
		}
	case "ping":
		resp.Result = map[string]any{}
	case "tools/list":
		resp.Result = map[string]any{"tools": mcpToolSpecs()}
	case "tools/call":
		var params struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil {
			resp.Error = &rpcError{Code: -32602, Message: "invalid tool call params"}
			return resp
		}
		resp.Result = execMCPTool(mgr, params.Name, params.Arguments)
	default:
		resp.Error = &rpcError{Code: -32601, Message: fmt.Sprintf("method not found: %s", req.Method)}
	}
	return resp
}

func mcpText(text string, isErr bool) map[string]any {
	return map[string]any{
		"content": []map[string]any{{"type": "text", "text": text}},
		"isError": isErr,
	}
}

func mcpJSON(v any) map[string]any {
	raw, _ := json.MarshalIndent(v, "", "  ")
	return mcpText(string(raw), false)
}

func argStr(m map[string]any, key string) string {
	if m == nil {
		return ""
	}
	if v, ok := m[key].(string); ok {
		return strings.TrimSpace(v)
	}
	return ""
}

func argInt(m map[string]any, key string, def int) int {
	if m == nil {
		return def
	}
	switch v := m[key].(type) {
	case float64:
		if int(v) > 0 {
			return int(v)
		}
	case int:
		if v > 0 {
			return v
		}
	}
	return def
}

func execMCPTool(mgr *cloudvault.Manager, name string, args map[string]any) map[string]any {
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	switch name {
	case "cloud_vault_status":
		st := mgr.Status()
		if st.ConfiguredURLs > 0 && !st.Indexed {
			if fresh, err := mgr.EnsureIndex(ctx, false); err == nil {
				st = fresh
			}
		}
		return mcpJSON(st)
	case "cloud_vault_recommend":
		q := argStr(args, "query")
		if q == "" {
			return mcpText("query is required", true)
		}
		rec, err := mgr.Recommend(ctx, q, argInt(args, "limit", 6))
		if err != nil {
			return mcpText(err.Error(), true)
		}
		return mcpJSON(rec)
	case "cloud_vault_search":
		entries, err := mgr.Search(ctx, argStr(args, "query"), argStr(args, "ext"), argStr(args, "source"), argInt(args, "limit", 30))
		if err != nil {
			return mcpText(err.Error(), true)
		}
		return mcpJSON(map[string]any{"count": len(entries), "entries": entries})
	case "cloud_vault_list":
		files, folders, err := mgr.List(ctx, argStr(args, "prefix"), argInt(args, "limit", 50))
		if err != nil {
			return mcpText(err.Error(), true)
		}
		return mcpJSON(map[string]any{"prefix": argStr(args, "prefix"), "folders": folders, "files": files})
	case "cloud_vault_read":
		res, err := mgr.ReadText(ctx, argStr(args, "path"), argInt(args, "max_chars", 24000))
		if err != nil {
			return mcpText(err.Error(), true)
		}
		return mcpText(fmt.Sprintf("# Cloud Vault File: %s (%d bytes)\n\n%s", res.Path, res.Size, res.Content), false)
	case "cloud_vault_image":
		res, err := mgr.ReadImage(ctx, argStr(args, "path"))
		if err != nil {
			return mcpText(err.Error(), true)
		}
		return map[string]any{
			"content": []map[string]any{
				{"type": "text", "text": fmt.Sprintf("Cloud Vault image: %s (%s, %d bytes)", res.Path, res.MIME, res.Size)},
				{"type": "image", "data": res.Base64, "mimeType": res.MIME},
			},
			"isError": false,
		}
	case "cloud_vault_extract":
		res, err := mgr.Extract(ctx, argStr(args, "path"))
		if err != nil {
			return mcpText(err.Error(), true)
		}
		return mcpJSON(res)
	default:
		return mcpText("unknown tool: "+name, true)
	}
}
