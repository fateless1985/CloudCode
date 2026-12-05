package cloudconnect

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

// USBStatus is the GetCloudConnectUSB payload: ADB tunnel state, connected
// Android devices, LAN addresses, and detected USB-tethering addresses.
type USBStatus struct {
	ADBPath      string   `json:"adbPath"`
	ADBFound     bool     `json:"adbFound"`
	Devices      []string `json:"devices"`
	TunnelActive bool     `json:"tunnelActive"`
	TunnelPort   int      `json:"tunnelPort"`
	LANIPs       []string `json:"lanIPs"`
	TetherIPs    []string `json:"tetherIPs"`
	Message      string   `json:"message"`
}

// adbManager tracks ADB availability and the USB reverse tunnel state.
type adbManager struct {
	runCommand func(ctx context.Context, name string, args ...string) (string, error)
	tunnelPort int
	active     bool
}

func newADBManager(opts Options) adbManager {
	run := opts.RunCommand
	if run == nil {
		run = defaultRunCommand
	}
	return adbManager{runCommand: run}
}

func defaultRunCommand(ctx context.Context, name string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	out, err := cmd.CombinedOutput()
	return string(out), err
}

// DetectADB locates the adb binary (PATH + common SDK install locations).
func DetectADB() string {
	if path, err := exec.LookPath("adb"); err == nil && path != "" {
		return path
	}
	candidates := []string{}
	home := userHomeDir()
	switch runtime.GOOS {
	case "windows":
		candidates = []string{
			`C:\Program Files (x86)\Android\android-sdk\platform-tools\adb.exe`,
			`C:\Program Files\Android\Android Studio\platform-tools\adb.exe`,
			home + `\AppData\Local\Android\Sdk\platform-tools\adb.exe`,
		}
	case "darwin":
		candidates = []string{
			home + "/Library/Android/sdk/platform-tools/adb",
			"/opt/homebrew/bin/adb",
			"/usr/local/bin/adb",
		}
	default:
		candidates = []string{
			home + "/Android/Sdk/platform-tools/adb",
			"/usr/bin/adb",
			"/usr/local/bin/adb",
		}
	}
	for _, candidate := range candidates {
		if candidate == "" {
			continue
		}
		if _, err := exec.LookPath(candidate); err == nil {
			return candidate
		}
	}
	return ""
}

func userHomeDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return home
}

// listADBDevices runs `adb devices` and parses connected device serials.
func (m *adbManager) listADBDevices(ctx context.Context, adbPath string) ([]string, error) {
	if adbPath == "" {
		return nil, errors.New("adb binary not found")
	}
	out, err := m.runCommand(ctx, adbPath, "devices")
	if err != nil {
		return nil, fmt.Errorf("adb devices: %w", err)
	}
	devices := []string{}
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(strings.ToLower(line), "list of devices") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) >= 2 && fields[1] == "device" {
			devices = append(devices, fields[0])
		}
	}
	return devices, nil
}

// enableTunnel creates the ADB USB reverse tunnel so the phone's localhost
// reaches the desktop CloudConnect server with zero Wi-Fi.
func (s *Server) enableTunnel(ctx context.Context) error {
	adbPath := DetectADB()
	if adbPath == "" {
		return errors.New("ADB not found. Install Android platform-tools and ensure USB debugging is enabled")
	}
	devices, err := s.adb.listADBDevices(ctx, adbPath)
	if err != nil {
		return err
	}
	if len(devices) == 0 {
		return errors.New("no Android device detected. Plug in the USB cable and accept the debugging prompt")
	}

	s.mu.RLock()
	port := s.port
	if s.running && s.boundPort > 0 {
		port = s.boundPort
	}
	s.mu.RUnlock()

	reverseSpec := fmt.Sprintf("tcp:%d", port)
	if _, err := s.adb.runCommand(ctx, adbPath, "reverse", reverseSpec, reverseSpec); err != nil {
		return fmt.Errorf("adb reverse %s: %w", reverseSpec, err)
	}

	s.mu.Lock()
	s.adb.active = true
	s.adb.tunnelPort = port
	s.mu.Unlock()

	s.logInfo("cloudconnect", fmt.Sprintf("ADB USB tunnel active on port %d for %d device(s)", port, len(devices)))
	return nil
}

// disableTunnel removes the ADB reverse tunnel.
func (s *Server) disableTunnel(ctx context.Context) error {
	adbPath := DetectADB()
	s.mu.Lock()
	port := s.adb.tunnelPort
	s.adb.active = false
	s.adb.tunnelPort = 0
	s.mu.Unlock()

	if adbPath == "" || port == 0 {
		return nil
	}
	reverseSpec := fmt.Sprintf("tcp:%d", port)
	_, _ = s.adb.runCommand(ctx, adbPath, "reverse", "--remove", reverseSpec)
	s.logInfo("cloudconnect", "ADB USB tunnel removed")
	return nil
}

// USBStatus assembles the USB Connect tab status.
func (s *Server) USBStatus() USBStatus {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()

	status := USBStatus{
		ADBPath: DetectADB(),
		Devices: []string{},
		LANIPs:  []string{},
	}
	status.ADBFound = status.ADBPath != ""

	s.mu.RLock()
	status.TunnelActive = s.adb.active
	status.TunnelPort = s.adb.tunnelPort
	s.mu.RUnlock()

	if status.ADBFound {
		if devices, err := s.adb.listADBDevices(ctx, status.ADBPath); err == nil {
			status.Devices = devices
		} else {
			status.Message = "ADB present but device listing failed (is the phone unlocked with debugging allowed?)"
		}
	} else {
		status.Message = "ADB not found. Install Android platform-tools to use the USB tunnel."
	}

	lanIPs, tetherIPs := detectNetworkIPs()
	status.LANIPs = lanIPs
	status.TetherIPs = tetherIPs

	if status.TunnelActive {
		status.Message = fmt.Sprintf("USB tunnel active: phone can open http://127.0.0.1:%d via the USB QR", status.TunnelPort)
	}
	return status
}

// SetADBTunnel enables or disables the ADB reverse USB tunnel.
func (s *Server) SetADBTunnel(ctx context.Context, enabled bool) error {
	if enabled {
		return s.enableTunnel(ctx)
	}
	return s.disableTunnel(ctx)
}

// detectNetworkIPs splits local IPv4 addresses into regular LAN addresses
// and likely USB-tethering addresses (iPhone/Android hotspot-over-USB).
func detectNetworkIPs() (lanIPs []string, tetherIPs []string) {
	lanIPs = []string{}
	tetherIPs = []string{}
	ifaces, err := net.Interfaces()
	if err != nil {
		return lanIPs, tetherIPs
	}
	seen := map[string]bool{}
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		usbish := strings.Contains(name, "usb") || strings.Contains(name, "bridge") || strings.Contains(name, "tap")
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			ipNet, ok := addr.(*net.IPNet)
			if !ok {
				continue
			}
			ip4 := ipNet.IP.To4()
			if ip4 == nil || ip4.IsLoopback() {
				continue
			}
			ipStr := ip4.String()
			if seen[ipStr] {
				continue
			}
			seen[ipStr] = true
			if ip4.IsLinkLocalUnicast() || isTetherRange(ip4) || usbish {
				tetherIPs = append(tetherIPs, ipStr)
			} else {
				lanIPs = append(lanIPs, ipStr)
			}
		}
	}
	return lanIPs, tetherIPs
}

// isTetherRange reports whether the address sits in a common USB-tethering
// subnet (iPhone hotspot 172.20.10.0/28, RNDIS 192.168.42.0/24, etc).
func isTetherRange(ip net.IP) bool {
	for _, cidr := range []string{"172.20.10.0/28", "192.168.42.0/24", "192.168.43.0/24"} {
		_, network, err := net.ParseCIDR(cidr)
		if err != nil {
			continue
		}
		if network.Contains(ip) {
			return true
		}
	}
	return false
}
