package main

import (
	"embed"
	"log"
	"os"
	"runtime/debug"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

// configureLeanWebView2 sets Chromium/WebView2 memory-trimming flags before
// Wails boots the embedded Edge runtime, while keeping WebGL enabled for
// 3D Studio and Animation Studio.
func configureLeanWebView2() {
	leanFlags := []string{
		"--disable-features=msEdgeTranslate,msEdgeSidebarV2,msEdgeMiniMenu,msEdgeCollections,OptimizationHints,MediaRouter,AutofillServerCommunication,Translate",
		"--disable-background-networking",
		"--disable-component-update",
		"--disable-sync",
		"--disable-default-apps",
		"--disable-extensions",
		"--disable-domain-reliability",
		"--no-pings",
		"--disk-cache-size=2097152",
		"--media-cache-size=1048576",
		"--js-flags=--max-old-space-size=128",
	}
	existing := strings.TrimSpace(os.Getenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"))
	if existing == "" {
		_ = os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", strings.Join(leanFlags, " "))
		return
	}
	var toAdd []string
	for _, f := range leanFlags {
		key := strings.SplitN(f, "=", 2)[0]
		if !strings.Contains(existing, key) {
			toAdd = append(toAdd, f)
		}
	}
	if len(toAdd) > 0 {
		_ = os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", existing+" "+strings.Join(toAdd, " "))
	}
}

func main() {
	// Keep Go's desktop heap lean (default 100% lets static index memory double).
	debug.SetGCPercent(50)
	configureLeanWebView2()
	app := NewApp()

	err := wails.Run(&options.App{
		Title: "CloudCode",
		// 1240x800 opened taller than common 1366x768 laptop
		// screens, pushing the sidebar's bottom controls (gear / collapse)
		// past the screen edge. 1180x720 fits 1366x768 with room for the
		// title bar and taskbar.
		Width:            1180,
		Height:           720,
		MinWidth:         980,
		MinHeight:        620,
		BackgroundColour: &options.RGBA{R: 12, G: 16, B: 24, A: 1},
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		Windows: &windows.Options{
			DisablePinchZoom: true,
			ResizeDebounceMS: 16,
		},
		OnStartup:  app.OnStartup,
		OnShutdown: app.OnShutdown,
		Bind: []interface{}{
			app,
		},
	})
	if err != nil {
		log.Fatalf("CloudCode failed to start: %v", err)
	}
}
