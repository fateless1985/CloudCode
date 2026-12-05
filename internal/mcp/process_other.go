//go:build !windows

package mcp

import "os/exec"

type processGuard struct{}

func configureCmd(_ *exec.Cmd) {}

func attachProcessGuard(_ *exec.Cmd) *processGuard {
	return &processGuard{}
}

func (g *processGuard) Terminate() {}

func (g *processGuard) Close() {}
