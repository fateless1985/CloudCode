package cloudconnect

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// randomToken returns a URL-safe cryptographic random hex token of n bytes.
func randomToken(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

// randomPIN returns a zero-padded 6-digit PIN string.
func randomPIN() (string, error) {
	max := 1
	for i := 0; i < pinLength; i++ {
		max *= 10
	}
	buf := make([]byte, 8)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	value := int(buf[0])<<56 | int(buf[1])<<48 | int(buf[2])<<40 | int(buf[3])<<32 |
		int(buf[4])<<24 | int(buf[5])<<16 | int(buf[6])<<8 | int(buf[7])
	if value < 0 {
		value = -value
	}
	return fmt.Sprintf("%06d", value%max), nil
}

// advertiseIP picks the primary LAN IPv4 address used in pairing URLs.
// Preference order: non-loopback private IPv4 on a non-virtual interface,
// then any non-loopback IPv4, then loopback fallback.
func (s *Server) advertiseIP() string {
	if ip := strings.TrimSpace(s.opts.AdvertiseIP); ip != "" {
		return ip
	}
	ip := PrimaryLANIP()
	if ip == "" {
		return "127.0.0.1"
	}
	return ip
}

// PrimaryLANIP returns the best candidate LAN IPv4 address of this machine.
func PrimaryLANIP() string {
	ifaces, err := net.Interfaces()
	if err != nil {
		return ""
	}
	type candidate struct {
		ip      string
		score   int
		ifaceOK bool
	}
	var best *candidate
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		virtual := strings.Contains(name, "docker") || strings.Contains(name, "veth") ||
			strings.Contains(name, "br-") || strings.Contains(name, "vmnet") ||
			strings.Contains(name, "vboxnet") || strings.Contains(name, "tailscale")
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
			if ip4 == nil || ip4.IsLoopback() || ip4.IsLinkLocalUnicast() {
				continue
			}
			score := 0
			if isPrivateIPv4(ip4) {
				score += 2
			}
			if !virtual {
				score += 2
			}
			if strings.Contains(name, "wi") || strings.Contains(name, "en") || strings.Contains(name, "eth") {
				score++
			}
			c := candidate{ip: ip4.String(), score: score, ifaceOK: !virtual}
			if best == nil || c.score > best.score {
				cp := c
				best = &cp
			}
		}
	}
	if best == nil {
		return ""
	}
	return best.ip
}

func isPrivateIPv4(ip net.IP) bool {
	for _, cidr := range []string{"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"} {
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

// ---------------------------------------------------------------------------
// Paired-device persistence
// ---------------------------------------------------------------------------

type persistedDevices struct {
	Devices []DeviceInfo `json:"devices"`
}

func (s *Server) loadPersistedDevices() {
	if s.statePath == "" {
		return
	}
	raw, err := os.ReadFile(s.statePath)
	if err != nil {
		return
	}
	var persisted persistedDevices
	if err := json.Unmarshal(raw, &persisted); err != nil {
		return
	}
	for i := range persisted.Devices {
		dev := persisted.Devices[i]
		dev.Connected = false
		if strings.TrimSpace(dev.ID) == "" {
			continue
		}
		s.devices[dev.ID] = &dev
	}
}

func (s *Server) persistDevicesLocked() {
	if s.statePath == "" {
		return
	}
	persisted := persistedDevices{Devices: s.snapshotDevicesLocked()}
	raw, err := json.MarshalIndent(persisted, "", "  ")
	if err != nil {
		return
	}
	dir := filepath.Dir(s.statePath)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return
	}
	tmp := s.statePath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return
	}
	_ = os.Rename(tmp, s.statePath)
}

func (s *Server) snapshotDevicesLocked() []DeviceInfo {
	out := make([]DeviceInfo, 0, len(s.devices))
	for _, dev := range s.devices {
		out = append(out, *dev)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].LastSeenAt != out[j].LastSeenAt {
			return out[i].LastSeenAt > out[j].LastSeenAt
		}
		return out[i].PairedAt > out[j].PairedAt
	})
	return out
}

// nowUnix is a small seam for tests.
var nowUnix = func() int64 { return time.Now().Unix() }
