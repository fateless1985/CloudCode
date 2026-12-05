# CloudCode runtime data (root-exe layout)

When CloudCodeDesktopOSS.exe is launched from the project root, the app
resolves this data/ directory for local-vault items, checkpoints, the
cloud-vault cache, and exports. Production builds fall back to the OS
config directory (~/.config/CloudCodeDesktopOSS or %APPDATA%).
