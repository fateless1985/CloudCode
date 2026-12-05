//go:build !windows

package main

func querySystemMemoryMB() (uint64, uint64) {
	return 0, 0
}
