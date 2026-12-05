# CloudCode Chrome Extension (OSS)

MIT-licensed Chrome Manifest V3 extension that connects supported web AI assistants (Google Gemini, Google AI Studio, ChatGPT, Claude, Arena, DeepSeek, Kimi, Qwen, and more) to your local **CloudCode Desktop OSS** WebSocket MCP bridge (`ws://127.0.0.1:17615/ws`).

## License

Released under the [MIT License](../LICENSE).

## Install in Chrome / Edge (3 Steps)

1. Open `chrome://extensions` (or `edge://extensions`) in your browser and turn on **Developer mode** in the top-right corner.
2. Click **Load unpacked** and select this `extension/` directory (`CloudCode-Desktop-OSS/extension`).
3. Start **CloudCode Desktop OSS** (listening on port `17615` by default), open any supported AI web platform, and click the CloudCode toolbar icon or floating Liquid Glass pill to inject MCP tools and run commands in **Manual Approve (`ASK`)** or **Auto-Run (`AUTO`)** mode.
