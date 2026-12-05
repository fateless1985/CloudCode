package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

const (
	studio3DServerName  = "cloudcode-3d"
	studio3DExecTimeout = 28 * time.Second
)

// Studio3DExecRequest is emitted via Wails events to the desktop UI to run an
// action inside the embedded CloudCode 3D Studio viewport.
type Studio3DExecRequest struct {
	ID        string         `json:"id"`
	Tool      string         `json:"tool"`
	Action    string         `json:"action"`
	Args      map[string]any `json:"args"`
	AutoFocus bool           `json:"autoFocus"`
}

var studio3DToolActions = map[string]string{
	"studio3d_build":      "build",
	"studio3d_render":     "render",
	"studio3d_lighting":   "lighting",
	"studio3d_scene_info": "scene_info",
	"studio3d_export":     "export",
	"studio3d_rig":        "rig",
}

func builtinStudio3DTools() []mcp.ToolInfo {
	return []mcp.ToolInfo{
		{
			Server: studio3DServerName,
			Name:   "studio3d_build",
			Description: "Build or update a high-poly 3D model LIVE inside the CloudCode Desktop 3D Studio viewport and automatically display it to the user. " +
				"USE parametric high-poly generators first whenever building trees/cars/buildings/weapons/wings: " +
				"type 'tree' (species: 'oak'|'pine'|'sakura'|'autumn'|'willow'|'palm'|'dead'|'stylized', height, canopySpread, trunkRadius, detail:'high'|'ultra', seed), " +
				"'vehicle' (8 archetypes), 'architecture', 'weapon', 'airfoilWing', 'wheel', custom sculpted 'loft'/'smoothLoft', 'sweep', 'hollowRevolve', 'bevelbox', OR Three.js script(THREE, root, helpers). " +
				"NEVER stack plain spheres on cylinders for trees! Supports textures ('studs', 'wood', 'brick', 'metal', 'carbon', 'checker', 'concrete', 'marble', 'grid', 'none') and lighting presets ('studio', 'daylight', 'sunset', 'night', 'cyberpunk', 'dramatic').",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"name": map[string]any{
						"type":        "string",
						"description": "Model name shown in CloudCode 3D Studio",
					},
					"clear": map[string]any{
						"type":        "boolean",
						"description": "Clear previous scene before building (default true)",
					},
					"lighting": map[string]any{
						"description": "Lighting preset name or object (studio, daylight, sunset, night, cyberpunk, dramatic)",
					},
					"materials": map[string]any{
						"type":        "object",
						"description": "Named material map: { matName: { color, roughness, metalness, texture } }",
					},
					"parts": map[string]any{
						"type":        "array",
						"description": "Array of 3D part objects. Prefer parametric { type:'tree'|'vehicle'|'architecture'|'weapon'|'wing'|'wheel', ... } or high-poly 'loft'/'sweep'/'hollowRevolve'/'bevelbox', alongside box/wedge/cylinder/sphere/cone/torus/capsule/group with pos/rot/color/texture/material/mirrorX/children.",
						"items":       map[string]any{"type": "object"},
					},
					"script": map[string]any{
						"type":        "string",
						"description": "Optional Three.js procedural builder body with (THREE, root, helpers) in scope",
					},
				},
			},
		},
		{
			Server:      studio3DServerName,
			Name:        "studio3d_render",
			Description: "Capture a live JPEG screenshot of the current CloudCode Desktop 3D Studio model from a chosen camera angle so you can inspect and refine it.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"angle": map[string]any{
						"type":        "string",
						"description": "Camera angle: three_quarter, front, back, left, right, top, current",
						"default":     "three_quarter",
					},
					"width": map[string]any{
						"type":        "number",
						"description": "Render width in pixels (128-2048, default 768)",
					},
					"height": map[string]any{
						"type":        "number",
						"description": "Render height in pixels (128-2048, default 768)",
					},
				},
			},
		},
		{
			Server:      studio3DServerName,
			Name:        "studio3d_lighting",
			Description: "Adjust lighting preset, exposure, key/fill/rim lights, background color, floor, or fog inside the live CloudCode Desktop 3D Studio viewport.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"preset":       map[string]any{"type": "string", "description": "studio, daylight, sunset, night, cyberpunk, dramatic"},
					"exposure":     map[string]any{"type": "number"},
					"bgColor":      map[string]any{"type": "string"},
					"floor":        map[string]any{"type": "boolean"},
					"keyIntensity": map[string]any{"type": "number"},
					"rimIntensity": map[string]any{"type": "number"},
					"fog":          map[string]any{"type": "boolean"},
				},
			},
		},
		{
			Server:      studio3DServerName,
			Name:        "studio3d_scene_info",
			Description: "Inspect the current 3D model inside CloudCode Desktop 3D Studio (part count, triangle count, bounding box, floating parts check).",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
		},
		{
			Server:      studio3DServerName,
			Name:        "studio3d_export",
			Description: "Export the current model from CloudCode Desktop 3D Studio to GLB, glTF, OBJ, STL, PNG, or Blender Python.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"format": map[string]any{
						"type":        "string",
						"description": "Export format: glb, gltf, obj, stl, png, py",
						"default":     "glb",
					},
					"filename": map[string]any{
						"type":        "string",
						"description": "Optional filename without extension",
					},
				},
			},
		},
		{
			Server: studio3DServerName,
			Name:   "studio3d_rig",
			Description: "Auto-rig or custom-rig the current 3D Studio model with skeletal bones, toggle skeleton visualization, " +
				"preview live animations (idle, walk, happy), or pose individual bones. Exported .GLB/.GLTF/.PY files automatically include the rig and animations.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"action": map[string]any{
						"type":        "string",
						"description": "Rig action: auto, quadruped, biped, custom, animate, pose, clear, info",
						"default":     "auto",
					},
					"showSkeleton": map[string]any{
						"type":        "boolean",
						"description": "Show 3D joint spheres and bone shafts overlaid on the model",
					},
					"animation": map[string]any{
						"type":        "string",
						"description": "Preview animation clip: none, idle, walk, happy",
					},
					"time": map[string]any{
						"type":        "number",
						"description": "Optional animation evaluation time in seconds (pauses playback at exact frame for rendering)",
					},
					"speed": map[string]any{
						"type":        "number",
						"description": "Playback speed multiplier (0.25 - 2.0)",
					},
					"bone": map[string]any{
						"type":        "string",
						"description": "Bone name to pose when action='pose'",
					},
					"rot": map[string]any{
						"type":        "array",
						"description": "Local XYZ rotation in degrees [rx, ry, rz] when action='pose'",
					},
					"bones": map[string]any{
						"type":        "array",
						"description": "Custom bone definitions [{ name, parent, head, tail, targets? }] when action='custom'",
					},
				},
			},
		},
	}
}

func isStudio3DTool(toolName string) bool {
	_, ok := studio3DToolActions[strings.TrimSpace(toolName)]
	return ok
}

// callStudio3DTool routes CloudCode 3D Studio tool invocations to the live desktop Wails viewport.
func (a *App) callStudio3DTool(ctx context.Context, tool string, args map[string]any, started time.Time) mcp.CallToolResult {
	action, ok := studio3DToolActions[tool]
	if !ok {
		return mcp.CallToolResult{
			OK:         false,
			Server:     studio3DServerName,
			Tool:       tool,
			DurationMs: time.Since(started).Milliseconds(),
			Error:      fmt.Sprintf("unknown CloudCode 3D tool %q", tool),
		}
	}

	if args == nil {
		args = map[string]any{}
	}

	a.mu.Lock()
	appCtx := a.ctx
	logger := a.logger
	if a.studio3dPending == nil {
		a.studio3dPending = make(map[string]chan string)
	}
	a.studio3dSeq++
	reqID := fmt.Sprintf("s3d-%d-%d", time.Now().UnixNano(), a.studio3dSeq)
	respCh := make(chan string, 1)
	a.studio3dPending[reqID] = respCh
	a.mu.Unlock()

	defer func() {
		a.mu.Lock()
		delete(a.studio3dPending, reqID)
		a.mu.Unlock()
	}()

	if appCtx == nil {
		return mcp.CallToolResult{
			OK:         false,
			Server:     studio3DServerName,
			Tool:       tool,
			DurationMs: time.Since(started).Milliseconds(),
			Error:      "CloudCode Desktop UI is not ready yet",
		}
	}

	if logger != nil {
		logger.Info("studio3d", fmt.Sprintf("AI calling %s (%s)", tool, action))
	}

	a.emit("studio3d:exec", Studio3DExecRequest{
		ID:        reqID,
		Tool:      tool,
		Action:    action,
		Args:      args,
		AutoFocus: action == "build" || action == "lighting" || action == "rig",
	})

	timer := time.NewTimer(studio3DExecTimeout)
	defer timer.Stop()

	select {
	case rawJSON := <-respCh:
		return normalizeStudio3DExecResult(tool, rawJSON, time.Since(started).Milliseconds())
	case <-ctx.Done():
		return mcp.CallToolResult{
			OK:         false,
			Server:     studio3DServerName,
			Tool:       tool,
			DurationMs: time.Since(started).Milliseconds(),
			Error:      "CloudCode 3D Studio tool call canceled",
		}
	case <-timer.C:
		return mcp.CallToolResult{
			OK:         false,
			Server:     studio3DServerName,
			Tool:       tool,
			DurationMs: time.Since(started).Milliseconds(),
			Error:      "CloudCode 3D Studio viewport timed out (ensure the CloudCode Desktop window is open)",
		}
	}
}

// CompleteStudio3DExec is called by the Wails frontend once the embedded 3D Studio
// iframe finishes executing a studio3d:exec request.
func (a *App) CompleteStudio3DExec(reqID string, resultJSON string) ActionResult {
	id := strings.TrimSpace(reqID)
	if id == "" {
		return ActionResult{OK: false, Error: "request id is required"}
	}

	a.mu.Lock()
	ch, exists := a.studio3dPending[id]
	if exists {
		delete(a.studio3dPending, id)
	}
	a.mu.Unlock()

	if !exists {
		return ActionResult{OK: false, Error: "no pending 3D Studio request for id"}
	}

	select {
	case ch <- resultJSON:
	default:
	}
	return ActionResult{OK: true, Message: "Completed"}
}

func normalizeStudio3DExecResult(tool, rawJSON string, durationMs int64) mcp.CallToolResult {
	var parsed map[string]any
	if err := json.Unmarshal([]byte(rawJSON), &parsed); err != nil {
		return mcp.CallToolResult{
			OK:         false,
			Server:     studio3DServerName,
			Tool:       tool,
			DurationMs: durationMs,
			Error:      fmt.Sprintf("invalid 3D Studio response JSON: %v", err),
		}
	}

	okVal := true
	if rawOK, exists := parsed["ok"]; exists {
		if b, isBool := rawOK.(bool); isBool {
			okVal = b
		}
	}

	errText, _ := parsed["error"].(string)
	if !okVal {
		if strings.TrimSpace(errText) == "" {
			errText = "CloudCode 3D Studio action failed"
		}
		return mcp.CallToolResult{
			OK:         false,
			Server:     studio3DServerName,
			Tool:       tool,
			DurationMs: durationMs,
			Output:     parsed,
			Error:      errText,
		}
	}

	content := make([]map[string]any, 0, 4)

	// Build a concise text summary plus structured details (excluding large base64 images).
	summaryMap := make(map[string]any, len(parsed))
	for k, v := range parsed {
		if k == "images" || k == "dataUrl" {
			continue
		}
		summaryMap[k] = v
	}

	if txt, hasTxt := parsed["text"].(string); hasTxt && strings.TrimSpace(txt) != "" {
		content = append(content, map[string]any{
			"type": "text",
			"text": strings.TrimSpace(txt),
		})
	} else {
		pretty, _ := json.MarshalIndent(summaryMap, "", "  ")
		content = append(content, map[string]any{
			"type": "text",
			"text": string(pretty),
		})
	}

	if rawImages, ok := parsed["images"].([]any); ok {
		for _, item := range rawImages {
			imgMap, isMap := item.(map[string]any)
			if !isMap {
				continue
			}
			data, _ := imgMap["data"].(string)
			mime, _ := imgMap["mimeType"].(string)
			if strings.TrimSpace(data) == "" {
				continue
			}
			if strings.TrimSpace(mime) == "" {
				mime = "image/jpeg"
			}
			content = append(content, map[string]any{
				"type":     "image",
				"data":     data,
				"mimeType": mime,
			})
		}
	}

	return mcp.CallToolResult{
		OK:         true,
		Server:     studio3DServerName,
		Tool:       tool,
		DurationMs: durationMs,
		Output: map[string]any{
			"content": content,
			"isError": false,
		},
	}
}
