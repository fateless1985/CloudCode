package cloudconnect

import (
	_ "embed"
)

//go:embed remoteui/index.html
var remoteUIHTMLRaw []byte

//go:embed remoteui/logo.png
var remoteUILogoPNG []byte

// remoteUIHTML returns the embedded responsive CloudConnect remote UI page.
func remoteUIHTML() []byte {
	if len(remoteUIHTMLRaw) == 0 {
		return nil
	}
	return remoteUIHTMLRaw
}

// remoteUILogo returns the embedded CloudCode app logo PNG.
func remoteUILogo() []byte {
	if len(remoteUILogoPNG) == 0 {
		return nil
	}
	return remoteUILogoPNG
}
