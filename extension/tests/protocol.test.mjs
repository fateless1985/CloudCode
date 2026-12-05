// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const CloudCodeProtocol = require("../core/protocol.js");
const CloudCodeAdapters = require("../core/adapters.js");

const {
  FEEDBACK_MARKER,
  AI_PLATFORMS,
  parseLooseJSON,
  extractToolCalls,
  buildSystemPrompt,
  formatToolFeedback
} = CloudCodeProtocol;

test("AI_PLATFORMS defines all 19 supported platforms with complete metadata", () => {
  assert.equal(Array.isArray(AI_PLATFORMS), true);
  assert.equal(AI_PLATFORMS.length, 19);

  const expectedIds = [
    "gemini",
    "aistudio",
    "chatgpt",
    "claude",
    "arena",
    "deepseek",
    "kimi",
    "qwen",
    "grok",
    "mistral",
    "perplexity",
    "zai",
    "openrouter",
    "poe",
    "copilot",
    "huggingchat",
    "meta",
    "manus",
    "minimax"
  ];
  assert.deepEqual(AI_PLATFORMS.map((p) => p.id), expectedIds);

  for (const platform of AI_PLATFORMS) {
    assert.ok(platform.name && typeof platform.name === "string");
    assert.ok(platform.category && typeof platform.category === "string");
    assert.ok(platform.url && platform.url.startsWith("https://"));
    assert.ok(Array.isArray(platform.hostPatterns) && platform.hostPatterns.length >= 1);
  }
});

test("parseLooseJSON repairs unescaped Windows backslashes cleanly", () => {
  const raw = `{
    "tool": "export_place",
    "arguments": {
      "path": "C:\\Users\\LENOVO\\Downloads\\Roblox\\place.rbxl",
      "altPath": "D:\temp\new_build\scene.rbxl"
    }
  }`;
  // Pass literally single-backslash Windows paths inside raw JSON text:
  const unescapedRaw = String.raw`{
    "tool": "export_place",
    "arguments": {
      "path": "C:\Users\LENOVO\Downloads\Roblox\place.rbxl",
      "altPath": "D:\temp\new_build\scene.rbxl"
    }
  }`;

  const res = parseLooseJSON(unescapedRaw);
  assert.equal(res.ok, true, `Expected parse success, got: ${res.error}`);
  assert.equal(res.value.tool, "export_place");
  assert.equal(res.value.arguments.path, String.raw`C:\Users\LENOVO\Downloads\Roblox\place.rbxl`);
  assert.equal(res.value.arguments.altPath, String.raw`D:\temp\new_build\scene.rbxl`);

  // Already properly escaped JSON still works identically
  const validRes = parseLooseJSON(raw);
  assert.equal(validRes.ok, true);
  assert.equal(validRes.value.arguments.path, String.raw`C:\Users\LENOVO\Downloads\Roblox\place.rbxl`);
});

test("parseLooseJSON repairs raw multiline strings and tabs inside JSON", () => {
  const raw = `{
  "tool": "execute_luau",
  "arguments": {
    "code": "local a = 1
\tlocal b = 2
print(a + b)"
  }
}`;
  const res = parseLooseJSON(raw);
  assert.equal(res.ok, true, `Expected parse success, got: ${res.error}`);
  assert.equal(res.value.tool, "execute_luau");
  assert.equal(res.value.arguments.code, "local a = 1\n\tlocal b = 2\nprint(a + b)");
});

test("parseLooseJSON repairs trailing commas, comments, and smart quotes without corrupting URLs", () => {
  const raw = `{
    // Leading comment
    \u201ctool\u201d: \u201cfetch_docs\u201d,
    /* Block comment */
    "arguments": {
      "url": "https://create.roblox.com/docs", // trailing inline comment
      "tags": ["luau", "studio", ],
    },
  }`;
  const res = parseLooseJSON(raw);
  assert.equal(res.ok, true, `Expected parse success, got: ${res.error}`);
  assert.equal(res.value.tool, "fetch_docs");
  assert.equal(res.value.arguments.url, "https://create.roblox.com/docs");
  assert.deepEqual(res.value.arguments.tags, ["luau", "studio"]);
});

test("extractToolCalls parses fenced cloudcode blocks including loose JSON", () => {
  const text = [
    "I will inspect the Workspace hierarchy first.",
    "```cloudcode",
    String.raw`{
      "server": "roblox-studio",
      "tool": "get_workspace_tree",
      "arguments": {
        "maxDepth": 3,
        "exportPath": "C:\Users\Dev\tree.txt",
      }
    }`,
    "```"
  ].join("\n");

  const calls = extractToolCalls(text);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, "json");
  assert.equal(calls[0].server, "roblox-studio");
  assert.equal(calls[0].tool, "get_workspace_tree");
  assert.deepEqual(calls[0].arguments, {
    maxDepth: 3,
    exportPath: String.raw`C:\Users\Dev\tree.txt`
  });
  assert.ok(calls[0].id);
  assert.ok(calls[0].hash);
});

test("extractToolCalls parses json tool blocks and ignores non-tool json blocks", () => {
  const text = [
    "Example stats object (not a tool call):",
    "```json",
    '{"hp": 100, "speed": 16}',
    "```",
    "",
    "Actual tool call:",
    "```json",
    '{"tool": "insert_part", "arguments": {"name": "SpawnPad", "size": [6, 1, 6]}}',
    "```"
  ].join("\n");

  const calls = extractToolCalls(text);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, "json");
  assert.equal(calls[0].tool, "insert_part");
  assert.deepEqual(calls[0].arguments, { name: "SpawnPad", size: [6, 1, 6] });
});

test("extractToolCalls parses luau:run and ###LUA### blocks while ignoring passive luau blocks", () => {
  const text = [
    "Passive example (must NOT execute):",
    "```luau",
    'print("just an example")',
    "```",
    "",
    "Runnable Luau fence:",
    "```luau:run",
    "local p = Instance.new('Part')",
    "p.Parent = workspace",
    "```",
    "",
    "Legacy marker block:",
    "###LUA###",
    'print("legacy marker")',
    "###END_LUA###"
  ].join("\n");

  const calls = extractToolCalls(text);
  assert.equal(calls.length, 2);

  assert.equal(calls[0].kind, "luau");
  assert.equal(calls[0].tool, "execute_luau");
  assert.equal(calls[0].arguments.code, "local p = Instance.new('Part')\np.Parent = workspace");

  assert.equal(calls[1].kind, "luau");
  assert.equal(calls[1].tool, "execute_luau");
  assert.equal(calls[1].arguments.code, 'print("legacy marker")');
  assert.notEqual(calls[0].hash, calls[1].hash);
});

test("extractToolCalls respects FEEDBACK_MARKER ignore guard", () => {
  assert.equal(FEEDBACK_MARKER, "[CloudCode Tool Output]");

  const startsWithMarker = [
    `${FEEDBACK_MARKER} get_workspace_tree — OK (12ms)`,
    "```cloudcode",
    '{"tool": "should_not_extract"}',
    "```"
  ].join("\n");

  const containsMarker = [
    "Some wrapper text before:",
    `${FEEDBACK_MARKER} screen_capture — OK`,
    "```luau:run",
    'print("should_not_extract")',
    "```"
  ].join("\n");

  assert.deepEqual(extractToolCalls(startsWithMarker), []);
  assert.deepEqual(extractToolCalls(containsMarker), []);
});

test("buildSystemPrompt formats live tools, execution syntax, and skill markdown", () => {
  const tools = [
    {
      server: "roblox-studio",
      name: "execute_luau",
      description: "Execute Luau code inside Roblox Studio.",
      inputSchema: {
        type: "object",
        properties: { code: { type: "string" } },
        required: ["code"]
      }
    },
    {
      server: "roblox-studio",
      name: "screen_capture",
      description: "Capture the Roblox Studio viewport.",
      inputSchema: { type: "object", properties: {} }
    }
  ];
  const skills = [
    {
      name: "Roblox Luau Basics",
      filename: "roblox-luau-basics.md",
      content: "# Roblox Luau Basics\n\nAlways use `--!strict` and `task.wait()`."
    }
  ];

  const prompt = buildSystemPrompt(tools, skills);
  assert.ok(prompt.includes("```cloudcode"));
  assert.ok(prompt.includes("```luau:run"));
  assert.ok(prompt.includes("### Group: roblox-studio"));
  assert.ok(prompt.includes("- `execute_luau` (code*:string)"));
  assert.ok(prompt.includes("- `screen_capture` (none)"));
  assert.ok(prompt.includes("## Attached Skills"));
  assert.ok(prompt.includes("Always use `--!strict`"));

  const richPrompt = buildSystemPrompt([
    ...tools,
    { server: "cloudcode-3d", name: "studio3d_build", description: "Build 3D model", inputSchema: { type: "object", properties: {} } },
    { server: "cloudcode-vault", name: "cloud_vault_recommend", description: "Recommend vault files", inputSchema: { type: "object", properties: {} } },
    { server: "cloudcode-skills", name: "skill_read", description: "Read skill", inputSchema: { type: "object", properties: {} } },
    { server: "cloudcode-system", name: "local_vault_save", description: "Save local vault", inputSchema: { type: "object", properties: {} } }
  ], skills, {
    totalFiles: 41099,
    sources: [{ label: "BetterVault", fileCount: 36072 }, { label: "studmodel", fileCount: 387 }]
  });
  assert.ok(richPrompt.includes("CloudCode 3D Studio"));
  assert.ok(richPrompt.includes('type: "tree"'));
  assert.ok(richPrompt.includes("Cloud Vault (Zero-Download)"));
  assert.ok(richPrompt.includes("## Connected Cloud Vault"));
  assert.ok(richPrompt.includes("41,099"));
  assert.ok(richPrompt.includes("Local Skills"));
  assert.ok(richPrompt.includes("Local Vault & Checkpoints"));
});

test("formatToolFeedback normalizes MCP text and image content blocks", () => {
  const call = { tool: "screen_capture", server: "roblox-studio" };
  const fakePngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const mcpResult = {
    ok: true,
    server: "roblox-studio",
    tool: "screen_capture",
    durationMs: 42,
    output: {
      content: [
        { type: "text", text: "Captured Studio viewport at 1280x720." },
        { type: "image", data: `data:image/png;base64,${fakePngBase64}`, mimeType: "image/png" }
      ]
    }
  };

  const formatted = formatToolFeedback(call, mcpResult);
  assert.ok(formatted.text.startsWith(`${FEEDBACK_MARKER} screen_capture — OK (42ms)`));
  assert.ok(formatted.text.includes("Captured Studio viewport at 1280x720."));
  assert.ok(formatted.text.includes("[Attached 1 image]"));
  assert.equal(formatted.images.length, 1);
  assert.equal(formatted.images[0].data, fakePngBase64);
  assert.equal(formatted.images[0].mimeType, "image/png");

  // Feedback output itself must never be re-extracted as a tool call
  assert.deepEqual(extractToolCalls(formatted.text), []);
});

test("formatToolFeedback formats error states clearly", () => {
  const formatted = formatToolFeedback(
    { tool: "execute_luau" },
    { ok: false, durationMs: 15, error: "Studio connection refused" }
  );
  assert.ok(formatted.text.startsWith(`${FEEDBACK_MARKER} execute_luau — ERROR (15ms)`));
  assert.ok(formatted.text.includes("Error: Studio connection refused"));
  assert.deepEqual(formatted.images, []);
});

test("CloudCodeAdapters.detectSite identifies supported platforms including Kimi AI and universal fallback", () => {
  assert.equal(CloudCodeAdapters.detectSite("https://gemini.google.com/app").id, "gemini");
  assert.equal(CloudCodeAdapters.detectSite("https://aistudio.google.com/prompts/new_chat").id, "aistudio");
  assert.equal(CloudCodeAdapters.detectSite("https://chatgpt.com/c/123").id, "chatgpt");
  assert.equal(CloudCodeAdapters.detectSite("https://claude.ai/chat/abc").id, "claude");
  assert.equal(CloudCodeAdapters.detectSite("https://beta.arena.ai/").id, "arena");
  assert.equal(CloudCodeAdapters.detectSite("https://lmarena.ai/").id, "arena");
  assert.equal(CloudCodeAdapters.detectSite("https://kimi.ai/").id, "kimi");
  assert.equal(CloudCodeAdapters.detectSite("https://www.kimi.ai/chat/123").id, "kimi");
  assert.equal(CloudCodeAdapters.detectSite("https://www.kimi.com/").id, "kimi");
  assert.equal(CloudCodeAdapters.detectSite("https://kimi.moonshot.cn/").id, "kimi");
  assert.equal(CloudCodeAdapters.detectSite("https://qwen.ai/").id, "qwen");
  assert.equal(CloudCodeAdapters.detectSite("https://chat.qwen.ai/").id, "qwen");
  assert.equal(CloudCodeAdapters.detectSite("https://grok.com/").id, "grok");
  assert.equal(CloudCodeAdapters.detectSite("https://x.com/i/grok").id, "grok");
  assert.equal(CloudCodeAdapters.detectSite("https://www.meta.ai/").id, "meta");
  assert.equal(CloudCodeAdapters.detectSite("https://manus.im/app").id, "manus");
  assert.equal(CloudCodeAdapters.detectSite("https://chat.minimax.io/").id, "minimax");
  assert.equal(CloudCodeAdapters.detectSite("https://chatglm.cn/").id, "zai");
  assert.equal(CloudCodeAdapters.detectSite("https://huggingface.co/chat/conversation/1").id, "huggingchat");

  const fallback = CloudCodeAdapters.detectSite("https://custom.internal.ai/chat");
  assert.equal(fallback.id, "universal");
  assert.equal(fallback.supported, false);
  assert.equal(fallback.name, "custom.internal.ai");
});

test("CloudCodeAdapters Kimi DOM helpers detect disabled div send button and depth-7 editor wrapper", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  try {
    let clicked = false;
    const editorEl = {
      tagName: "DIV",
      className: "chat-input-editor",
      isContentEditable: true,
      disabled: false,
      classList: { contains: () => false },
      getAttribute: (k) => (k === "contenteditable" ? "true" : k === "data-lexical-editor" ? "true" : k === "role" ? "textbox" : null),
      closest: () => null,
      getBoundingClientRect: () => ({ left: 265, top: 333, right: 999, bottom: 381, width: 734, height: 48 }),
      parentElement: null
    };

    // Build 7-level parent chain ending at div.chat-editor[data-testid="chat-editor"]
    let cur = editorEl;
    const wrapperRect = { left: 248, top: 320, right: 1016, bottom: 434, width: 768, height: 114 };
    for (let i = 1; i <= 7; i += 1) {
      const isDepth7 = i === 7;
      const parent = {
        tagName: "DIV",
        className: isDepth7 ? "chat-editor" : `kimi-wrap-${i}`,
        getAttribute: (k) => (isDepth7 && k === "data-testid" ? "chat-editor" : null),
        getBoundingClientRect: () => (isDepth7 ? wrapperRect : { left: 260, top: 325, right: 1005, bottom: 390, width: 745, height: 65 }),
        parentElement: null
      };
      cur.parentElement = parent;
      cur = parent;
    }

    const sendBtnDisabled = {
      tagName: "DIV",
      className: "send-button-container disabled",
      classList: { contains: (c) => c === "disabled" },
      getAttribute: () => null,
      closest: (s) => (s.includes(".disabled") ? sendBtnDisabled : null),
      getBoundingClientRect: () => ({ left: 971, top: 389, right: 1007, bottom: 425, width: 36, height: 36 }),
      parentElement: cur,
      click: () => { clicked = true; }
    };
    const sendBtnEnabled = {
      tagName: "DIV",
      className: "send-button-container",
      classList: { contains: () => false },
      getAttribute: () => null,
      closest: () => null,
      getBoundingClientRect: () => ({ left: 971, top: 389, right: 1007, bottom: 425, width: 36, height: 36 }),
      parentElement: cur,
      click: () => { clicked = true; }
    };

    assert.equal(CloudCodeAdapters.isControlDisabled(sendBtnDisabled), true);
    assert.equal(CloudCodeAdapters.isControlDisabled(sendBtnEnabled), false);

    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.location = { href: "https://www.kimi.ai/" };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });
    globalThis.document = {
      body: {},
      documentElement: {},
      activeElement: null,
      querySelectorAll: (sel) => {
        if (sel.includes("chat-input-editor")) return [editorEl];
        if (sel.includes("send-button-container")) return [sendBtnEnabled];
        return [];
      }
    };

    const anchor = CloudCodeAdapters.getComposerAnchorRect();
    assert.ok(anchor);
    assert.equal(anchor.width, 768);
    assert.equal(anchor.height, 114);
    assert.equal(anchor.top, 320);

    const sent = await CloudCodeAdapters.clickSend();
    assert.equal(sent, true);
    assert.equal(clicked, true);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test("CloudCodeAdapters injectText avoids duplicate text on Kimi >4000-char paste-to-TXT and clickSend verifies send", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const prevDataTransfer = globalThis.DataTransfer;
  const prevClipboardEvent = globalThis.ClipboardEvent;
  const prevInputEvent = globalThis.InputEvent;
  const prevKeyboardEvent = globalThis.KeyboardEvent;

  try {
    let attachmentPresent = false;
    let sendEnabled = false;
    let clickShouldClear = true;
    const dispatched = [];

    const editorEl = {
      tagName: "DIV",
      className: "chat-input-editor",
      isContentEditable: true,
      isConnected: true,
      textContent: "",
      disabled: false,
      classList: { contains: () => false },
      getAttribute: (k) => (k === "contenteditable" ? "true" : k === "data-lexical-editor" ? "true" : k === "role" ? "textbox" : null),
      closest: () => null,
      contains: () => false,
      focus: () => {},
      getBoundingClientRect: () => ({ left: 265, top: 333, right: 999, bottom: 381, width: 734, height: 48 }),
      dispatchEvent: (ev) => {
        dispatched.push(ev.type);
        if (ev.type === "paste") {
          // Simulate Kimi intercepting >4000 char paste into TXT attachment card while leaving editor empty
          attachmentPresent = true;
          ev.defaultPrevented = true;
          // Finish simulated upload after 320ms
          setTimeout(() => { sendEnabled = true; }, 320);
        }
        return !ev.defaultPrevented;
      },
      parentElement: null
    };

    const fileCardEl = {
      tagName: "DIV",
      className: "file-card",
      getBoundingClientRect: () => (attachmentPresent ? { left: 265, top: 270, right: 420, bottom: 315, width: 155, height: 45 } : { width: 0, height: 0 })
    };

    const wrapperEl = {
      tagName: "DIV",
      className: "chat-editor",
      getAttribute: (k) => (k === "data-testid" ? "chat-editor" : null),
      getBoundingClientRect: () => ({ left: 248, top: 260, right: 1016, bottom: 434, width: 768, height: 174 }),
      querySelectorAll: (sel) => {
        if (attachmentPresent && sel.includes("file-card")) return [fileCardEl];
        return [];
      },
      get textContent() {
        return (attachmentPresent ? "# CloudCode MCP ... TXT 22.04 KB " : "") + editorEl.textContent;
      },
      parentElement: null
    };
    editorEl.parentElement = wrapperEl;

    const sendBtn = {
      tagName: "DIV",
      className: "send-button-container",
      classList: { contains: (c) => c === "disabled" && !sendEnabled },
      getAttribute: () => null,
      closest: (s) => (!sendEnabled && s.includes(".disabled") ? sendBtn : null),
      getBoundingClientRect: () => ({ left: 971, top: 389, right: 1007, bottom: 425, width: 36, height: 36 }),
      parentElement: wrapperEl,
      click: () => {
        if (sendEnabled && clickShouldClear) {
          editorEl.textContent = "";
          attachmentPresent = false;
        }
      }
    };

    globalThis.window = { innerWidth: 1280, innerHeight: 800, getSelection: () => ({ removeAllRanges: () => {}, addRange: () => {} }) };
    globalThis.location = { href: "https://www.kimi.ai/" };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });
    globalThis.DataTransfer = class { constructor() { this.data = {}; } setData(k, v) { this.data[k] = v; } };
    globalThis.ClipboardEvent = class { constructor(type, init) { this.type = type; this.clipboardData = init?.clipboardData; this.defaultPrevented = false; } };
    globalThis.InputEvent = class { constructor(type, init) { this.type = type; this.inputType = init?.inputType; this.data = init?.data; } };
    globalThis.KeyboardEvent = class { constructor(type, init) { this.type = type; this.key = init?.key; } };
    globalThis.document = {
      body: {},
      documentElement: {},
      activeElement: null,
      createRange: () => ({ selectNodeContents: () => {}, collapse: () => {} }),
      execCommand: () => false,
      querySelectorAll: (sel) => {
        if (sel.includes("chat-input-editor")) return [editorEl];
        if (sel.includes("send-button-container")) return [sendBtn];
        return [];
      }
    };

    const bigPrompt = "# CloudCode MCP Execution Bridge\n" + "x".repeat(6000);
    const ok = await CloudCodeAdapters.injectText(bigPrompt, {
      clearFirst: false,
      append: false,
      attachmentTriggerText: "CloudCode MCP connected. Read the attached instructions and confirm ready."
    });
    assert.equal(ok, true);
    assert.ok(dispatched.includes("paste"));
    assert.ok(editorEl.textContent.length > 0 && editorEl.textContent.length < 150, `Expected short trigger, got len=${editorEl.textContent.length}`);
    assert.equal(editorEl.textContent.includes("x".repeat(500)), false);

    // clickSend should wait for sendEnabled after 320ms, click, and verify message cleared
    const sent = await CloudCodeAdapters.clickSend();
    assert.equal(sent, true);
    assert.equal(editorEl.textContent, "");
    assert.equal(attachmentPresent, false);

    // If send never clears editor/attachment, clickSend must honestly return false
    editorEl.textContent = "Unsent message still sitting here";
    attachmentPresent = true;
    sendEnabled = false;
    clickShouldClear = false;
    const fastDoc = globalThis.document;
    fastDoc.querySelectorAll = (sel) => (sel.includes("chat-input-editor") ? [editorEl] : []);
    const stuckRes = await CloudCodeAdapters.clickSend();
    assert.equal(stuckRes, false);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
    globalThis.DataTransfer = prevDataTransfer;
    globalThis.ClipboardEvent = prevClipboardEvent;
    globalThis.InputEvent = prevInputEvent;
    globalThis.KeyboardEvent = prevKeyboardEvent;
  }
});

test("extractToolCalls ignores echoed placeholder tool names like <tool_name>", () => {
  const echoed = [
    "Sure, I can use this format:",
    "```cloudcode",
    '{"tool": "<tool_name>", "arguments": { "param": "value" }}',
    "```",
    "```cloudcode",
    '{"tool": "tool_name", "arguments": {}}',
    "```"
  ].join("\n");

  assert.deepEqual(extractToolCalls(echoed), []);
});

test("buildSystemPrompt explains live extension bridge, handshake rule, and 3D Studio opt-in", () => {
  const tools = [
    { server: "roblox", name: "list_roblox_studios", description: "List studios", inputSchema: { type: "object", properties: {} } },
    { server: "roblox", name: "execute_luau", description: "Run Luau", inputSchema: { type: "object", properties: { code: { type: "string" }, studio_id: { type: "string" } }, required: ["code", "studio_id"] } },
    { server: "cloudcode-3d", name: "studio3d_build", description: "Build 3D", inputSchema: { type: "object", properties: {} } }
  ];
  const prompt = buildSystemPrompt(tools, []);
  assert.ok(prompt.includes("browser extension is actively running"));
  assert.ok(prompt.includes("Initial Handshake Rule"));
  assert.ok(prompt.includes("DO NOT emit any tool blocks"));
  assert.ok(prompt.includes("Opt-In ONLY"));
  assert.ok(prompt.includes("list_roblox_studios"));
});

test("CloudCodeAdapters extracts ChatGPT CodeMirror 6 (.cm-content/.cm-line) fenced blocks cleanly", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  try {
    const mkNode = (tag, opts = {}) => {
      const node = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        className: opts.className || "",
        textContent: opts.text || "",
        children: opts.children ? [...opts.children] : [],
        childNodes: opts.children ? [...opts.children] : [],
        isConnected: true,
        parentElement: null,
        previousElementSibling: opts.prev || null,
        ownerDocument: { createTextNode: (t) => ({ nodeType: 3, nodeValue: t, textContent: t }) },
        getAttribute: (k) => (opts.attrs && opts.attrs[k]) || null,
        querySelector: (sel) => {
          if (sel === ".cm-content" || sel === "code, .cm-content") {
            return node.children.find((c) => c.className === "cm-content") || null;
          }
          if (sel === "code") return null;
          if (sel === "span, div, p") return node.children[0] || null;
          return null;
        },
        querySelectorAll: (sel) => {
          if (sel === "pre") return opts.pres || [];
          if (sel === ".cm-line") return node.children.filter((c) => c.className === "cm-line");
          return [];
        },
        contains: (other) => other === node || node.children.includes(other),
        remove: () => {},
        replaceWith: (replacement) => {
          if (node.parentElement) {
            const idx = node.parentElement.childNodes.indexOf(node);
            if (idx >= 0) node.parentElement.childNodes[idx] = replacement;
          }
        },
        cloneNode: () => node
      };
      Object.defineProperty(node, "firstElementChild", { get: () => node.children[0] || null });
      Object.defineProperty(node, "firstChild", { get: () => node.childNodes[0] || null });
      Object.defineProperty(node, "nextSibling", {
        get: () => {
          if (!node.parentElement) return null;
          const idx = node.parentElement.childNodes.indexOf(node);
          return idx >= 0 ? (node.parentElement.childNodes[idx + 1] || null) : null;
        }
      });
      for (const ch of node.children) ch.parentElement = node;
      return node;
    };

    const headerSpan = mkNode("span", { text: "cloudcode Kodu kopyala" });
    const headerDiv = mkNode("div", { children: [headerSpan], text: "cloudcode Kodu kopyala" });
    const line1 = mkNode("div", { className: "cm-line", text: '{"tool": "list_roblox_studios",' });
    const line2 = mkNode("div", { className: "cm-line", text: ' "arguments": {}}' });
    const cmContent = mkNode("div", { className: "cm-content", children: [line1, line2] });
    const pre = mkNode("pre", { children: [headerDiv, cmContent] });
    const assistantMsg = mkNode("div", {
      attrs: { "data-message-id": "msg-cm6", "data-message-author-role": "assistant" },
      children: [pre],
      pres: [pre]
    });

    globalThis.window = { location: { href: "https://chatgpt.com/c/test" } };
    globalThis.location = { href: "https://chatgpt.com/c/test" };
    globalThis.document = {
      querySelectorAll: (sel) => (sel.includes("assistant") ? [assistantMsg] : [])
    };

    const msgs = CloudCodeAdapters.getAssistantMessages();
    assert.equal(msgs.length, 1);
    const calls = extractToolCalls(msgs[0].text);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].tool, "list_roblox_studios");
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
  }
});

test("CloudCodeAdapters detects Google AI Studio nested ms-code-block headers for luau:run and Cloudcode", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  try {
    const mkNode = (tag, opts = {}) => {
      const node = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        className: opts.className || "",
        textContent: opts.text || "",
        children: opts.children ? [...opts.children] : [],
        childNodes: opts.children ? [...opts.children] : [],
        isConnected: true,
        parentElement: null,
        previousElementSibling: opts.prev || null,
        ownerDocument: { createTextNode: (t) => ({ nodeType: 3, nodeValue: t, textContent: t }) },
        getAttribute: (k) => (opts.attrs && opts.attrs[k]) || null,
        querySelector: (sel) => {
          if (sel === "code" || sel === "code, .cm-content") {
            return node.children.find((c) => c.tagName === "CODE") || null;
          }
          if (sel === "span, div, p") return node.children[0] || null;
          return null;
        },
        querySelectorAll: (sel) => (sel === "pre" ? (opts.pres || []) : []),
        contains: (other) => {
          if (other === node) return true;
          return node.children.some((c) => c.contains(other));
        },
        remove: () => {},
        replaceWith: (replacement) => {
          if (node.parentElement) {
            const idx = node.parentElement.childNodes.indexOf(node);
            if (idx >= 0) node.parentElement.childNodes[idx] = replacement;
          }
        },
        cloneNode: () => node
      };
      Object.defineProperty(node, "firstElementChild", { get: () => node.children[0] || null });
      Object.defineProperty(node, "firstChild", { get: () => node.childNodes[0] || null });
      Object.defineProperty(node, "nextSibling", {
        get: () => {
          if (!node.parentElement) return null;
          const idx = node.parentElement.childNodes.indexOf(node);
          return idx >= 0 ? (node.parentElement.childNodes[idx + 1] || null) : null;
        }
      });
      for (const ch of node.children) ch.parentElement = node;
      return node;
    };

    // Simulate Angular Material nested panel: ms-code-block -> [header(<> luau:run), body -> pre -> code]
    const headerSpan = mkNode("span", { text: "<> luau:run" });
    const headerBar = mkNode("mat-expansion-panel-header", { children: [headerSpan], text: "<> luau:run" });
    const codeEl = mkNode("code", { text: 'print("hello from aistudio")' });
    const pre = mkNode("pre", { children: [codeEl] });
    const panelBody = mkNode("div", { className: "mat-expansion-panel-body", children: [pre] });
    const panelContent = mkNode("div", { className: "mat-expansion-panel-content", children: [panelBody], prev: headerBar });
    const msCodeBlock = mkNode("ms-code-block", { children: [headerBar, panelContent] });
    const modelTurn = mkNode("ms-chat-turn", {
      attrs: { "data-turn-role": "Model", id: "turn-1" },
      children: [msCodeBlock],
      pres: [pre]
    });

    globalThis.window = { location: { href: "https://aistudio.google.com/prompts/new_chat" } };
    globalThis.location = { href: "https://aistudio.google.com/prompts/new_chat" };
    globalThis.document = {
      querySelectorAll: (sel) => (sel.includes('data-turn-role="Model"') ? [modelTurn] : [])
    };

    const msgs = CloudCodeAdapters.getAssistantMessages();
    assert.equal(msgs.length, 1);
    const calls = extractToolCalls(msgs[0].text);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].tool, "execute_luau");
    assert.equal(calls[0].arguments.code, 'print("hello from aistudio")');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
  }
});

test("extractToolCalls supports untagged JSON tool blocks while ignoring untagged non-tool code", () => {
  const reply = [
    "Executing directly now:",
    "```",
    '{"tool": "execute_luau", "arguments": {"code": "print(123)"}}',
    "```",
    "Plain untagged notes should be ignored:",
    "```",
    "local x = 42",
    "```"
  ].join("\n");

  const calls = extractToolCalls(reply);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tool, "execute_luau");
  assert.equal(calls[0].arguments.code, "print(123)");
});

test("buildSystemPrompt forbids manual copy-paste instructions and formatToolFeedback appends continuation cue", () => {
  const prompt = buildSystemPrompt([
    { server: "roblox", name: "execute_luau", description: "Run Luau", inputSchema: { type: "object", properties: {} } },
    { server: "cloudcode-vault", name: "cloud_vault_recommend", description: "Vault", inputSchema: { type: "object", properties: {} } }
  ]);
  assert.ok(prompt.includes("No Manual Copy-Paste"));
  assert.ok(prompt.includes("NEVER"));
  assert.ok(prompt.includes("luau:run"));

  const fb = formatToolFeedback({ tool: "execute_luau" }, { ok: true, text: "Created Part" });
  assert.ok(fb.text.includes("do NOT ask the user to copy-paste"));
  assert.deepEqual(extractToolCalls(fb.text), []);
});

test("CloudCodeAdapters.clickSend works in hidden background tab with 0x0 layout rects and custom sleepImpl", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const sleepCalls = [];

  try {
    CloudCodeAdapters.setSleepImpl(async (ms) => {
      sleepCalls.push(ms);
    });

    let clicked = false;
    const composer = {
      tagName: "TEXTAREA",
      value: "[CloudCode Tool Output] ok",
      isConnected: true,
      disabled: false,
      focus: () => {},
      getAttribute: () => null,
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
      parentElement: null
    };
    const sendBtn = {
      tagName: "BUTTON",
      disabled: false,
      classList: { contains: () => false },
      getAttribute: (k) => (k === "aria-label" ? "Send message" : null),
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
      parentElement: null,
      click: () => {
        clicked = true;
        composer.value = "";
      }
    };

    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.location = { href: "https://chatgpt.com/c/bg-test" };
    globalThis.getComputedStyle = () => ({ display: "inline-flex", visibility: "visible", opacity: "1" });
    globalThis.document = {
      hidden: true,
      body: {},
      documentElement: {},
      activeElement: null,
      querySelectorAll: (sel) => {
        if (sel.includes("textarea")) return [composer];
        if (sel.includes("Send") || sel.includes("submit")) return [sendBtn];
        return [];
      }
    };

    const sent = await CloudCodeAdapters.clickSend();
    assert.equal(sent, true);
    assert.equal(clicked, true);
    assert.ok(sleepCalls.length >= 1, "expected custom background sleepImpl to be invoked");
  } finally {
    CloudCodeAdapters.setSleepImpl(null);
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test("extractToolCalls strips leading line numbers from Qwen/Monaco cloudcode blocks", () => {
  const qwenReply = [
    "```cloudcode",
    '1 {"tool": "studio3d_build", "arguments": {"clear": true, "name": "Boeing 747"}}',
    "```"
  ].join("\n");

  const calls = extractToolCalls(qwenReply);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tool, "studio3d_build");
  assert.equal(calls[0].arguments.name, "Boeing 747");
});

test("buildSystemPrompt groups tools without bracketed server prefix that confuses Qwen native tool calls", () => {
  const prompt = buildSystemPrompt([
    { server: "cloudcode-3d", name: "studio3d_build", description: "Build 3D model", inputSchema: { type: "object", properties: {} } }
  ]);
  assert.ok(!prompt.includes("- [cloudcode-3d]"), "must not prefix tool bullet with [cloudcode-3d]");
  assert.ok(prompt.includes("### Group: cloudcode-3d"));
  assert.ok(prompt.includes("- `studio3d_build`"));
});

test("CloudCodeAdapters.getComposerAnchorRect on Qwen ignores code-block editors and anchors to bottom chat input", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  try {
    const codeBlockTextarea = {
      tagName: "TEXTAREA",
      disabled: false,
      closest: (sel) => (sel.includes(".cm-editor") || sel.includes(".monaco-editor") ? {} : null),
      getAttribute: () => null,
      getBoundingClientRect: () => ({ left: 260, top: 260, right: 900, bottom: 320, width: 640, height: 60 }),
      parentElement: null
    };
    const realChatInput = {
      tagName: "TEXTAREA",
      disabled: false,
      closest: () => null,
      getAttribute: (k) => (k === "placeholder" ? "Ask Qwen" : null),
      getBoundingClientRect: () => ({ left: 260, top: 710, right: 980, bottom: 760, width: 720, height: 50 }),
      parentElement: null
    };

    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.location = { href: "https://chat.qwen.ai/c/test-123" };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });
    globalThis.document = {
      body: {},
      documentElement: {},
      activeElement: null,
      querySelectorAll: (sel) => {
        if (sel.includes("Ask Qwen")) return [realChatInput];
        if (sel === "textarea") return [codeBlockTextarea, realChatInput];
        return [];
      }
    };

    const anchor = CloudCodeAdapters.getComposerAnchorRect();
    assert.ok(anchor);
    assert.equal(anchor.top, 710);
    assert.equal(anchor.height, 50);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

// ============================================================================
// v1.0.0 additions — CloudCodeSnippets (W3/W4/W5/W1/W2/W6 pure helpers)
// ============================================================================
const CloudCodeSnippets = require("../core/snippets.js");
const fs = require("node:fs");
const path = require("node:path");

const {
  isCollapsibleSystemMessage,
  isToolOutputMessage,
  countCodeLines,
  shouldCollapseCode,
  normalizeSnippetLanguage,
  snippetMetaFromCode,
  normalizeGlassMode,
  nextGlassMode,
  mapDesktopThemeToHud,
  normalizeAccents,
  normalizeDesktopAppearance,
  echoPrefixOf,
  detectSendEcho,
  composerHoldsSentText,
  sendReattemptAllowed,
  buildPromptReceipt,
  pickBestRemotePromptTabId,
  buildCloudConnectAnnouncement,
  roundedRectSDF,
  computeLensMapPixel,
  SNIPPET_STYLES,
  GLASS_MODES
} = CloudCodeSnippets;

test("CloudCodeSnippets detects CloudCode handshake and system messages for collapsing", () => {
  assert.equal(isCollapsibleSystemMessage("# CloudCode MCP Execution Bridge (LIVE)\n\nHOW THIS WORKS..."), true);
  assert.equal(isCollapsibleSystemMessage("CloudCode MCP connected. Read the attached instructions and reply briefly."), true);
  assert.equal(isCollapsibleSystemMessage("CloudCode mcp connected. lowercased variant."), true);
  assert.equal(isCollapsibleSystemMessage("Please build me a spawn pad with a script."), false);
  assert.equal(isCollapsibleSystemMessage(`${FEEDBACK_MARKER} execute_luau — OK`), false);
  assert.equal(isCollapsibleSystemMessage(""), false);
});

test("CloudCodeSnippets detects tool-output feedback messages for collapsing", () => {
  assert.equal(isToolOutputMessage(`${FEEDBACK_MARKER} execute_luau — OK (12ms)\nCreated Part`), true);
  assert.equal(isToolOutputMessage("Plain user question without marker"), false);
});

test("CloudCodeSnippets shouldCollapseCode honors 3-line / 160-char thresholds", () => {
  assert.equal(countCodeLines("a\nb\nc"), 3);
  assert.equal(countCodeLines("single line"), 1);
  assert.equal(countCodeLines(""), 0);
  assert.equal(shouldCollapseCode("one\ntwo"), false, "2 short lines must stay visible");
  assert.equal(shouldCollapseCode("one\ntwo\nthree"), true);
  assert.equal(shouldCollapseCode("x".repeat(160)), true);
  assert.equal(shouldCollapseCode("x".repeat(159)), false);
  assert.equal(shouldCollapseCode("   \n  \n"), false, "blank code is never collapsible");
});

test("CloudCodeSnippets language badge mapping covers luau, cs, js, py and raw classes", () => {
  assert.equal(normalizeSnippetLanguage("luau"), "Luau");
  assert.equal(normalizeSnippetLanguage(".cs"), "C#");
  assert.equal(normalizeSnippetLanguage("cs"), "C#");
  assert.equal(normalizeSnippetLanguage("csharp"), "C#");
  assert.equal(normalizeSnippetLanguage("language-js"), "JavaScript");
  assert.equal(normalizeSnippetLanguage("lang-python"), "Python");
  assert.equal(normalizeSnippetLanguage("ps1"), "PowerShell");
  assert.equal(normalizeSnippetLanguage("json"), "JSON");
  assert.equal(normalizeSnippetLanguage("txt"), "", "plaintext resolves to no badge");
  assert.equal(normalizeSnippetLanguage("kotlin"), "Kotlin", "unknown tokens capitalize");
});

test("CloudCodeSnippets snippetMetaFromCode builds ServerScript-style titles and line counts", () => {
  const luauLines = Array.from({ length: 42 }, (_, i) => `local value${i} = ${i}`).join("\n");
  const meta = snippetMetaFromCode(`--!strict\n${luauLines}`, "luau");
  assert.equal(meta.lines, 43);
  assert.equal(meta.lang, "Luau");
  assert.equal(meta.kind, "ServerScript");
  assert.equal(meta.title, "ServerScript · 43 lines");

  const csCode = "using System;\nnamespace X {}\nclass Y {}";
  const csMeta = snippetMetaFromCode(csCode, ".cs");
  assert.equal(csMeta.lang, "C#");
  assert.equal(csMeta.kind, "C#");
  assert.equal(csMeta.title, "C# · 3 lines");

  const unlabeled = snippetMetaFromCode("local part = Instance.new(\"Part\")\npart.Parent = workspace\nprint(part)", "");
  assert.equal(unlabeled.kind, "ServerScript", "Roblox-shaped code without a language tag maps to ServerScript");
  assert.equal(unlabeled.lang, "");

  const jsonMeta = snippetMetaFromCode('{"tool": "x"}', "json");
  assert.equal(jsonMeta.kind, "JSON");
});

test("normalizeGlassMode maps invalid values to clear and cycles all four modes", () => {
  assert.equal(normalizeGlassMode("clear"), "clear");
  assert.equal(normalizeGlassMode("PEARL"), "pearl");
  assert.equal(normalizeGlassMode("reflective"), "reflective");
  assert.equal(normalizeGlassMode("frosted"), "frosted");
  assert.equal(normalizeGlassMode("bogus"), "clear");
  assert.equal(normalizeGlassMode(null), "clear");
  assert.equal(normalizeGlassMode(""), "clear");
  assert.deepEqual([...GLASS_MODES], ["clear", "frosted", "pearl", "reflective"]);
  assert.equal(nextGlassMode("frosted"), "pearl");
  assert.equal(nextGlassMode("reflective"), "clear");
  assert.equal(nextGlassMode("junk"), "frosted", "cycle starts from normalized clear");
});

test("mapDesktopThemeToHud and normalizeDesktopAppearance map desktop appearance payloads", () => {
  assert.equal(mapDesktopThemeToHud("midnight-ink"), "midnight-ink");
  assert.equal(mapDesktopThemeToHud("midnight-oled"), "midnight-ink");
  assert.equal(mapDesktopThemeToHud("liquid-glass"), "liquid-glass");
  assert.equal(mapDesktopThemeToHud("cloud-sky"), "cloud-sky");
  assert.equal(mapDesktopThemeToHud("cloud-dark"), "cloud-dark");
  assert.equal(mapDesktopThemeToHud("xmas"), "xmas");
  assert.equal(mapDesktopThemeToHud("hotdog"), "", "unknown desktop theme keeps local HUD theme");

  const appearance = normalizeDesktopAppearance({
    theme: "midnight-ink",
    glassMode: "clear",
    accentColors: ["#0aff98", "#0a84ff", "#94c5ff"],
    xmasSnow: true
  });
  assert.equal(appearance.theme, "midnight-ink");
  assert.equal(appearance.glassMode, "clear");
  assert.deepEqual(appearance.accentColors, ["#0aff98", "#0a84ff", "#94c5ff"]);
  assert.equal(appearance.xmasSnow, true);

  const bad = normalizeDesktopAppearance({ theme: "nope", glassMode: "nope", accentColors: ["red", "#3c3", "x"] });
  assert.equal(bad.theme, "");
  assert.equal(bad.glassMode, "");
  assert.deepEqual(bad.accentColors, ["", "#33cc33", ""]);
  assert.deepEqual(normalizeAccents(null), ["", "", ""]);
});

test("hud.css and BASE_STYLES ship all four glass modes, the anti-echo glass layer, and midnight-ink", () => {
  const hudCss = fs.readFileSync(path.join(import.meta.dirname, "../content/hud.css"), "utf8");
  const contentJs = fs.readFileSync(path.join(import.meta.dirname, "../content/content.js"), "utf8");

  for (const surface of [hudCss, contentJs]) {
    assert.ok(surface.includes('[data-glass="clear"]'), "clear mode selector missing");
    assert.ok(surface.includes('[data-glass="frosted"]') || surface.includes("--cc-glass-filter: blur(36px)"), "frosted default missing");
    assert.ok(surface.includes('[data-glass="pearl"]'), "pearl mode selector missing");
    assert.ok(surface.includes('[data-glass="reflective"]'), "reflective mode selector missing");
    assert.ok(surface.includes(".cc-glass-bg"), "anti-echo background layer class missing");
    // v1.3 perf: SVG displacement refraction removed — cheap composited blur only
    assert.ok(!surface.includes("url(#liquid-refract"), "SVG displacement filters must stay removed (perf)");
    assert.ok(/--cc-glass-filter:\s*blur\(/.test(surface), "cheap blur glass filter missing");
    assert.ok(surface.includes(".no-ext-glass"), "CSP blur fallback class missing");
    assert.ok(surface.includes('[data-theme="midnight-ink"]'), "midnight-ink theme block missing");
    assert.ok(surface.includes('[data-theme="cloud-dark"]'), "cloud-dark theme block missing");
    assert.ok(surface.includes('[data-theme="xmas"]'), "xmas theme block missing");
    assert.ok(surface.includes(".cc-send-state"), "send state chip missing");
    assert.ok(surface.includes("--cc-accent-1"), "accent slot 1 missing");
    assert.ok(surface.includes("--cc-accent-2"), "accent slot 2 missing");
    assert.ok(surface.includes("--cc-accent-3"), "accent slot 3 missing");
  }

  assert.ok(SNIPPET_STYLES.includes("cc-snippet-host") || SNIPPET_STYLES.includes(":host"), "snippet pill styles must be shadow-scoped");
  assert.ok(SNIPPET_STYLES.includes(".cc-snippet-pill"), "snippet pill class missing");
  assert.ok(SNIPPET_STYLES.includes(".cc-snip-expanded"), "snippet expanded code area missing");
  assert.ok(!SNIPPET_STYLES.includes("url(#liquid-refract"), "snippet pills must not use displacement filters (perf)");
  assert.ok(SNIPPET_STYLES.includes("blur(10px)"), "pill blur filter missing");
  assert.ok(SNIPPET_STYLES.includes(".no-ext-glass"), "snippet CSP fallback missing");
});

test("detectSendEcho confirms via echo prefix, streaming, and composer-cleared signals", () => {
  const prefix = echoPrefixOf("Build a lava tower with 3 platforms and glowing crystals");
  assert.equal(prefix.length, 40);

  // (a) new user message whose text contains the stable prefix
  const echo = detectSendEcho({
    prefix,
    beforeCount: 2,
    afterCount: 3,
    afterText: "Build a lava tower with 3 platforms and glowing crystals on each floor",
    composerCleared: true,
    streaming: false
  });
  assert.equal(echo.confirmed, true);
  assert.equal(echo.reason, "echo");

  // (b) streaming started
  const streaming = detectSendEcho({ prefix, beforeCount: 2, afterCount: 2, afterText: "", composerCleared: false, streaming: true });
  assert.equal(streaming.confirmed, true);
  assert.equal(streaming.reason, "streaming");

  // (c) composer cleared AND user message count increased
  const cleared = detectSendEcho({ prefix: "zzz-not-present", beforeCount: 1, afterCount: 2, afterText: "unrelated text", composerCleared: true, streaming: false });
  assert.equal(cleared.confirmed, true);
  assert.equal(cleared.reason, "cleared");

  // No signal: composer still holds text and nothing changed
  const none = detectSendEcho({ prefix, beforeCount: 2, afterCount: 2, afterText: "old message", composerCleared: false, streaming: false });
  assert.equal(none.confirmed, false);

  // Cleared composer alone (count unchanged) must NOT confirm
  const clearedOnly = detectSendEcho({ prefix, beforeCount: 2, afterCount: 2, afterText: "", composerCleared: true, streaming: false });
  assert.equal(clearedOnly.confirmed, false);

  // Prefix must actually match the new message, not any count bump
  const wrongEcho = detectSendEcho({ prefix, beforeCount: 2, afterCount: 3, afterText: "totally different text", composerCleared: false, streaming: false });
  assert.equal(wrongEcho.confirmed, false);
});

test("composerHoldsSentText guards re-attempts and sendReattemptAllowed allows exactly ONE retry", () => {
  assert.equal(composerHoldsSentText("Build a lava tower now please", "Build a lava tower"), true);
  assert.equal(composerHoldsSentText("", "Build a lava tower"), false);
  assert.equal(composerHoldsSentText("something else entirely", "Build a lava tower"), false);
  assert.equal(composerHoldsSentText("full text", ""), false);

  assert.equal(sendReattemptAllowed({ reattempts: 0, composerHoldsText: true, echoConfirmed: false }), true);
  assert.equal(sendReattemptAllowed({ reattempts: 1, composerHoldsText: true, echoConfirmed: false }), false, "only one re-attempt ever");
  assert.equal(sendReattemptAllowed({ reattempts: 0, composerHoldsText: false, echoConfirmed: false }), false, "no text in composer means no re-attempt");
  assert.equal(sendReattemptAllowed({ reattempts: 0, composerHoldsText: true, echoConfirmed: true }), false, "echo landed means no re-attempt");
});

test("buildPromptReceipt normalizes the cloudconnect/prompt_receipt params", () => {
  assert.deepEqual(buildPromptReceipt({ ok: true, detail: "Confirmed sent", device: "iPhone 15" }), {
    ok: true,
    detail: "Confirmed sent",
    device: "iPhone 15"
  });
  assert.deepEqual(buildPromptReceipt({}), { ok: false, detail: "", device: "" });
  const long = buildPromptReceipt({ ok: false, detail: "x".repeat(500), device: "y".repeat(200) });
  assert.equal(long.detail.length, 300);
  assert.equal(long.device.length, 80);
});

test("pickBestRemotePromptTabId prefers last-active chat tab, then connected chat, then active, then first", () => {
  const candidates = [
    { id: 11, url: "https://chatgpt.com/c/1", active: false, hasConnectedChat: false },
    { id: 22, url: "https://claude.ai/chat/2", active: false, hasConnectedChat: true },
    { id: 33, url: "https://gemini.google.com/app", active: true, hasConnectedChat: false }
  ];
  assert.equal(pickBestRemotePromptTabId(candidates, 33), 33, "preferred tab wins");
  assert.equal(pickBestRemotePromptTabId(candidates, null), 22, "connected chat is next");
  assert.equal(pickBestRemotePromptTabId(candidates.map((c) => ({ ...c, hasConnectedChat: false })), null), 33, "active tab follows");
  assert.equal(pickBestRemotePromptTabId(candidates.map((c) => ({ ...c, hasConnectedChat: false, active: false })), 99), 11, "first AI tab is the fallback");
  assert.equal(pickBestRemotePromptTabId([], null), null);
  assert.equal(pickBestRemotePromptTabId([{ id: 5, url: "chrome://newtab" }], null), null, "non-http tabs are never eligible");
});

test("buildCloudConnectAnnouncement normalizes id/tool/title and truncates previews to 80 chars", () => {
  const pending = [
    { id: "msg-1::abc::0", tool: "execute_luau", title: "execute_luau", preview: "local p = Instance.new('Part')\n" + "x".repeat(200) },
    { callKey: "msg-1::def::1", tool: "screen_capture", preview: "short" },
    { tool: "broken-no-id", preview: "ignored" }
  ];
  const out = buildCloudConnectAnnouncement(pending);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "msg-1::abc::0");
  assert.equal(out[0].tool, "execute_luau");
  assert.equal(out[0].title, "execute_luau");
  assert.equal(out[0].preview.length, 80);
  assert.equal(out[1].id, "msg-1::def::1");
  assert.equal(out[1].title, "screen_capture", "missing title falls back to tool");
  assert.deepEqual(buildCloudConnectAnnouncement(null), []);
});

test("roundedRectSDF and computeLensMapPixel produce a bounded bevel normal map", () => {
  // Inside the rounded rect the signed distance is negative.
  assert.ok(roundedRectSDF(240, 80, 480, 160, 80) < 0);
  // Far outside is positive.
  assert.ok(roundedRectSDF(-50, 80, 480, 160, 80) > 0);

  // Deep interior stays neutral (no displacement).
  assert.deepEqual(computeLensMapPixel(240, 80, 480, 160, 80, 22), [128, 128, 255]);
  // Near the middle of the left edge (inside the rim band) the x normal flips.
  const edgePixel = computeLensMapPixel(4, 80, 480, 160, 80, 22);
  assert.notDeepEqual(edgePixel, [128, 128, 255]);
  assert.ok(edgePixel[0] < 128, "left-edge gradient points outward (R below neutral)");
  assert.equal(edgePixel[2], 255);
  // Top edge bends the y channel instead.
  const topPixel = computeLensMapPixel(240, 3, 480, 160, 80, 22);
  assert.ok(topPixel[1] < 128);

  // All channels stay within byte bounds across a sweep.
  for (let x = 0; x <= 480; x += 17) {
    for (let y = 0; y <= 160; y += 13) {
      const px = computeLensMapPixel(x, y, 480, 160, 80, 22);
      for (const channel of px) {
        assert.ok(channel >= 0 && channel <= 255);
      }
      assert.equal(px[2], 255);
    }
  }
});

test("confirmed send: clickSend + echo detection + prompt receipt resolve confirmed while composer clears and user message lands", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;

  try {
    CloudCodeAdapters.setSleepImpl(async () => {});

    const userLog = ["previous question"];
    const mkUserNode = (text) => ({
      nodeType: 1,
      tagName: "DIV",
      contains: () => false,
      firstChild: { nodeType: 3, nodeValue: text, nextSibling: null },
      childNodes: [{ nodeType: 3, nodeValue: text }]
    });
    const composer = {
      tagName: "TEXTAREA",
      value: "Build a lava tower with 3 platforms",
      isConnected: true,
      disabled: false,
      focus: () => {},
      getAttribute: () => null,
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 700, right: 700, bottom: 740, width: 700, height: 40 }),
      parentElement: null
    };
    const sendBtn = {
      tagName: "BUTTON",
      disabled: false,
      classList: { contains: () => false },
      getAttribute: (k) => (k === "aria-label" ? "Send message" : null),
      closest: () => null,
      getBoundingClientRect: () => ({ left: 710, top: 700, right: 750, bottom: 740, width: 40, height: 40 }),
      parentElement: null,
      click: () => {
        composer.value = ""; // composer clears
        userLog.push("Build a lava tower with 3 platforms"); // message lands in the log
      }
    };

    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.location = { href: "https://chatgpt.com/c/confirm" };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });
    globalThis.document = {
      body: {},
      documentElement: {},
      activeElement: null,
      querySelectorAll: (sel) => {
        if (sel.includes("textarea")) return [composer];
        if (sel.includes("Send") || sel.includes("submit")) return [sendBtn];
        if (sel.includes("user")) return userLog.map(mkUserNode);
        return [];
      }
    };

    const before = CloudCodeAdapters.getUserTurnInfo();
    const sent = await CloudCodeAdapters.clickSend();
    assert.equal(sent, true);

    // Verification step (the same helpers hud:send_tick drives in content.js).
    const after = CloudCodeAdapters.getUserTurnInfo();
    const echo = detectSendEcho({
      prefix: echoPrefixOf("Build a lava tower with 3 platforms"),
      beforeCount: before.count,
      afterCount: after.count,
      afterText: after.text,
      composerCleared: composer.value.trim().length === 0,
      streaming: false
    });
    assert.equal(echo.confirmed, true);
    assert.equal(echo.reason, "echo");

    const receipt = buildPromptReceipt({ ok: true, detail: "message echoed in chat log", device: "Pixel 8" });
    assert.deepEqual(receipt, { ok: true, detail: "message echoed in chat log", device: "Pixel 8" });
  } finally {
    CloudCodeAdapters.setSleepImpl(null);
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test("confirmed send: stuck composer allows exactly ONE re-attempt and then queues (no duplicate sends)", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;

  try {
    CloudCodeAdapters.setSleepImpl(async () => {});
    let clickCount = 0;
    const userLog = ["previous turn"];
    const mkUserNode = (text) => ({
      nodeType: 1,
      tagName: "DIV",
      contains: () => false,
      firstChild: { nodeType: 3, nodeValue: text, nextSibling: null },
      childNodes: [{ nodeType: 3, nodeValue: text }]
    });
    const composer = {
      tagName: "TEXTAREA",
      value: "Stuck message that never leaves the composer",
      isConnected: true,
      disabled: false,
      focus: () => {},
      getAttribute: () => null,
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 700, right: 700, bottom: 740, width: 700, height: 40 }),
      parentElement: null
    };
    const sendBtn = {
      tagName: "BUTTON",
      disabled: false,
      classList: { contains: () => false },
      getAttribute: (k) => (k === "aria-label" ? "Send message" : null),
      closest: () => null,
      getBoundingClientRect: () => ({ left: 710, top: 700, right: 750, bottom: 740, width: 40, height: 40 }),
      parentElement: null,
      click: () => {
        clickCount += 1;
        // Site refuses to send: composer keeps the text, no new user message.
      }
    };

    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.location = { href: "https://chatgpt.com/c/stuck" };
    globalThis.getComputedStyle = () => ({ display: "block", visibility: "visible", opacity: "1" });
    globalThis.document = {
      body: {},
      documentElement: {},
      activeElement: null,
      querySelectorAll: (sel) => {
        if (sel.includes("textarea")) return [composer];
        if (sel.includes("Send") || sel.includes("submit")) return [sendBtn];
        if (sel.includes("user")) return userLog.map(mkUserNode);
        return [];
      }
    };

    const sentText = "Stuck message that never leaves the composer";
    let attempts = 0;
    let reattempts = 0;
    let echoConfirmed = false;

    // First attempt (the initial clickSend of sendWithConfirmation).
    attempts += 1;
    const clickSendAttempt = () => {
      attempts += 0;
      return CloudCodeAdapters.clickSend();
    };
    const first = await clickSendAttempt();

    // Verification sees no echo, composer still holds text.
    const after = CloudCodeAdapters.getUserTurnInfo();
    const echo = detectSendEcho({
      prefix: echoPrefixOf(sentText),
      beforeCount: 1,
      afterCount: after.count,
      afterText: after.text,
      composerCleared: !composerHoldsSentText(composer.value, sentText),
      streaming: false
    });
    assert.equal(echo.confirmed, false);

    // Guarded re-attempt policy: exactly one extra clickSend invocation.
    while (sendReattemptAllowed({ reattempts, composerHoldsText: composerHoldsSentText(composer.value, sentText), echoConfirmed })) {
      reattempts += 1;
      attempts += 1;
      await CloudCodeAdapters.clickSend();
    }
    // A third attempt must be refused by the policy.
    assert.equal(sendReattemptAllowed({ reattempts, composerHoldsText: true, echoConfirmed: false }), false);

    assert.equal(first, false, "clickSend honestly reports the refusal");
    assert.equal(attempts, 2, "exactly initial + one re-attempt, never more");
    assert.equal(clickCount, 4, "each clickSend attempt performs at most its two internal clicks");
    assert.equal(echoConfirmed, false);
    // Final state: queued.
    assert.equal(composerHoldsSentText(composer.value, sentText), true);
  } finally {
    CloudCodeAdapters.setSleepImpl(null);
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test("confirmed send: bg-tick-driven verification completes while document.hidden", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevGetComputedStyle = globalThis.getComputedStyle;

  try {
    CloudCodeAdapters.setSleepImpl(async () => {});
    let delivered = false;
    const userLog = ["older turn", "older turn 2"];
    const mkUserNode = (text) => ({
      nodeType: 1,
      tagName: "DIV",
      contains: () => false,
      firstChild: { nodeType: 3, nodeValue: text, nextSibling: null },
      childNodes: [{ nodeType: 3, nodeValue: text }]
    });
    const composer = {
      tagName: "TEXTAREA",
      value: "Hidden tab delivery check message",
      isConnected: true,
      disabled: false,
      focus: () => {},
      getAttribute: () => null,
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
      parentElement: null
    };
    const sendBtn = {
      tagName: "BUTTON",
      disabled: false,
      classList: { contains: () => false },
      getAttribute: (k) => (k === "aria-label" ? "Send message" : null),
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
      parentElement: null,
      click: () => {
        if (delivered) return;
        delivered = true;
        composer.value = "";
        userLog.push("Hidden tab delivery check message");
      }
    };

    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.location = { href: "https://chatgpt.com/c/hidden" };
    globalThis.getComputedStyle = () => ({ display: "inline-flex", visibility: "visible", opacity: "1" });
    globalThis.document = {
      hidden: true,
      body: {},
      documentElement: {},
      activeElement: null,
      querySelectorAll: (sel) => {
        if (sel.includes("textarea")) return [composer];
        if (sel.includes("Send") || sel.includes("submit")) return [sendBtn];
        if (sel.includes("user")) return userLog.map(mkUserNode);
        return [];
      }
    };

    const sentText = "Hidden tab delivery check message";
    const before = CloudCodeAdapters.getUserTurnInfo();
    const sent = await CloudCodeAdapters.clickSend();
    assert.equal(sent, true);
    assert.equal(globalThis.document.hidden, true);

    // Simulate the hud:send_tick wake-ups (handleSendWakeTick -> runSendVerificationCheck):
    // each tick re-runs getUserTurnInfo + detectSendEcho without any timers.
    let confirmed = null;
    for (let tick = 0; tick < 5 && !confirmed; tick += 1) {
      const after = CloudCodeAdapters.getUserTurnInfo();
      const echo = detectSendEcho({
        prefix: echoPrefixOf(sentText),
        beforeCount: before.count,
        afterCount: after.count,
        afterText: after.text,
        composerCleared: !composerHoldsSentText(composer.value, sentText),
        streaming: false
      });
      if (echo.confirmed) {
        confirmed = echo;
      }
    }
    assert.ok(confirmed, "verification must complete from tick-driven checks while hidden");
  } finally {
    CloudCodeAdapters.setSleepImpl(null);
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test("hiding code blocks with display:none never breaks tool-call extraction", () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  try {
    const mkNode = (tag, opts = {}) => {
      const node = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        className: opts.className || "",
        textContent: opts.text || "",
        children: opts.children ? [...opts.children] : [],
        childNodes: opts.children ? [...opts.children] : [],
        isConnected: true,
        parentElement: null,
        previousElementSibling: opts.prev || null,
        ownerDocument: { createTextNode: (t) => ({ nodeType: 3, nodeValue: t, textContent: t }) },
        getAttribute: (k) => (opts.attrs && opts.attrs[k]) || null,
        querySelector: (sel) => {
          if (sel === "code" || sel === "code, .cm-content") {
            return node.children.find((c) => c.tagName === "CODE") || null;
          }
          if (sel === "span, div, p") return node.children[0] || null;
          return null;
        },
        querySelectorAll: (sel) => (sel === "pre" ? (opts.pres || []) : []),
        contains: (other) => {
          if (other === node) return true;
          return node.children.some((c) => c.contains(other));
        },
        remove: () => {},
        replaceWith: (replacement) => {
          if (node.parentElement) {
            const idx = node.parentElement.childNodes.indexOf(node);
            if (idx >= 0) node.parentElement.childNodes[idx] = replacement;
          }
        },
        cloneNode: () => node
      };
      Object.defineProperty(node, "firstElementChild", { get: () => node.children[0] || null });
      Object.defineProperty(node, "firstChild", { get: () => node.childNodes[0] || null });
      Object.defineProperty(node, "nextSibling", {
        get: () => {
          if (!node.parentElement) return null;
          const idx = node.parentElement.childNodes.indexOf(node);
          return idx >= 0 ? (node.parentElement.childNodes[idx + 1] || null) : null;
        }
      });
      for (const ch of node.children) ch.parentElement = node;
      return node;
    };

    // The pre was collapsed into a snippet pill: display:none applied via inline style.
    const codeEl = mkNode("code", { text: '{"tool": "list_roblox_studios",\n "arguments": {}}' });
    const pre = mkNode("pre", {
      children: [codeEl],
      attrs: { style: "display: none;", "data-message-id": "hidden-pre" }
    });
    const assistantMsg = mkNode("div", {
      attrs: { "data-message-author-role": "assistant", "data-message-id": "msg-hidden" },
      children: [pre],
      pres: [pre]
    });

    globalThis.window = { location: { href: "https://chatgpt.com/c/hidden-pre" } };
    globalThis.location = { href: "https://chatgpt.com/c/hidden-pre" };
    globalThis.document = {
      querySelectorAll: (sel) => (sel.includes("assistant") ? [assistantMsg] : [])
    };

    const extracted = CloudCodeAdapters.extractPreCodeText(pre);
    assert.ok(extracted.includes("list_roblox_studios"));

    const msgs = CloudCodeAdapters.getAssistantMessages();
    assert.equal(msgs.length, 1);
    const calls = extractToolCalls(msgs[0].text);
    assert.equal(calls.length, 1, "hidden (collapsed) code blocks must still be scanned for tool calls");
    assert.equal(calls[0].tool, "list_roblox_studios");
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
  }
});

// ---------------------------------------------------------------------------
// v1.1 — Dynamic Island, Spotlight, Quick Look & Universal Clipboard wiring
// ---------------------------------------------------------------------------
const { readFileSync: readDistFile } = require("node:fs");
const { fileURLToPath: distURL } = require("node:url");
const __dirname = path.dirname(distURL(import.meta.url));
const readDist = (rel) => readDistFile(path.join(__dirname, rel), "utf8");

test("app.js ships the Dynamic Island engine with idle/active/expanded morphing", () => {
  const appJs = readDist("../../frontend/dist/app.js");
  assert.ok(appJs.includes('id="dynamic-island"') || appJs.includes("dynamic-island"));
  assert.ok(appJs.includes("function setIslandMode"));
  assert.ok(appJs.includes("function setIslandBusy"));
  assert.ok(appJs.includes("function bindDynamicIslandEvents"));
  // Island actions: Pause / Undo / Stop / Logs
  for (const actionId of ["island-action-pause", "island-action-undo", "island-action-stop", "island-action-logs"]) {
    assert.ok(appJs.includes(actionId), `missing ${actionId}`);
  }
  // Chat streaming drives the island label live
  assert.ok(appJs.includes("Writing code"));
});

test("app.css carries the island morph + FAST instant view switching (v1.3 perf)", () => {
  const appCss = readDist("../../frontend/dist/app.css");
  const appJs = readDist("../../frontend/dist/app.js");
  assert.ok(appCss.includes(".island-pill"));
  assert.ok(appCss.includes("@keyframes islandWave"));
  // v1.4 Motion Blur (Settings > Motion & Effects): one GPU-composited
  // transform+filter streak on the incoming view, gated by data-motionblur,
  // killed under prefers-reduced-motion. Must stay cheap: no backdrop-filter,
  // no clip-path anywhere near it.
  const mbBlock = appCss.slice(appCss.indexOf("v1.4: Motion Blur"));
  assert.ok(mbBlock.includes("@keyframes mbTabIn"), "motion blur keyframes missing");
  assert.ok(mbBlock.includes("[data-motionblur=\"subtle\"]"), "subtle mode vars missing");
  assert.ok(mbBlock.includes("[data-motionblur=\"full\"]"), "full mode vars missing");
  assert.ok(/@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none/.test(mbBlock), "reduced-motion guard missing");
  assert.ok(!/backdrop-filter\s*:/.test(mbBlock), "motion blur must not use backdrop-filter");
  assert.ok(!/clip-path\s*:/.test(mbBlock), "motion blur must not animate clip-path");
  assert.ok(appJs.includes("cloudcode.motionBlur"), "motion blur persistence key missing");
  assert.ok(appJs.includes("--mb-dir"), "motion blur direction var wiring missing");
  // v1.3 PERFORMANCE: the liquid pour (animated full-screen backdrop-filter
  // per frame) and ALL SVG displacement refraction (backdrop-filter: url())
  // were removed — they lagged the app even on high-end GPUs. Views switch
  // instantly; glass uses only cheap composited blur chains.
  assert.ok(!appJs.includes("runLiquidReveal"), "liquid pour engine must stay removed (perf)");
  assert.ok(!appCss.includes("url(#liquid-refract"), "displacement refraction must stay removed (perf)");
  assert.ok(!appCss.includes("orbDrift"), "infinite orb drift animations must stay removed (perf)");
  assert.ok(appJs.includes("sec.classList.toggle(\"active\", sec.id === `view-${viewName}`)"), "instant view switching missing");
  assert.ok(/backdrop-filter: blur\(var\(--glass-blur/.test(appCss), "cheap glass blur chain missing");
  assert.ok(appCss.includes(".cmdk-spotlight"));
  assert.ok(appCss.includes(".quicklook-panel"));
});

test("Spotlight (Ctrl+K) searches skills, vault, checkpoints, 3D assets and MCP tools", () => {
  const appJs = readDist("../../frontend/dist/app.js");
  assert.ok(appJs.includes("function buildSpotlightIndex"));
  assert.ok(appJs.includes("STUDIO3D_ASSET_LIBRARY"));
  assert.ok(appJs.includes('kind: "skill"'));
  assert.ok(appJs.includes('kind: "vault"'));
  assert.ok(appJs.includes('kind: "checkpoint"'));
  assert.ok(appJs.includes('kind: "asset"'));
  assert.ok(appJs.includes('kind: "tool"'));
  assert.ok(appJs.includes("hydrateSpotlightData"));
});

test("Quick Look (Space) opens a floating glass preview from the spotlight", () => {
  const appJs = readDist("../../frontend/dist/app.js");
  assert.ok(appJs.includes("function openQuickLook"));
  assert.ok(appJs.includes("function openSkillQuickLook"));
  assert.ok(appJs.includes('ev.key === " "'));
});

test("HUD content script implements the Dynamic Island morph with quick actions", () => {
  const contentJs = readDist("../content/content.js");
  assert.ok(contentJs.includes("cc-pill-label"));
  assert.ok(contentJs.includes("setIslandActivity"));
  assert.ok(contentJs.includes("clearIslandActivity"));
  assert.ok(contentJs.includes("pillPauseBtn"));
  assert.ok(contentJs.includes("pillUndoBtn"));
  assert.ok(contentJs.includes("cc-pill-wave"));
});

test("HUD stylesheet ships the island label/wave/quick-action morph styles", () => {
  const hudCss = readDist("../content/hud.css");
  assert.ok(hudCss.includes(".cc-pill-label"));
  assert.ok(hudCss.includes(".cc-pill-wave"));
  assert.ok(hudCss.includes("@keyframes ccIslandWave"));
  assert.ok(hudCss.includes(".cc-pill-qa"));
});

test("CloudConnect remote UI carries Instant Session Handoff + Universal Clipboard", () => {
  const remoteUi = readDist("../../internal/cloudconnect/remoteui/index.html");
  assert.ok(remoteUi.includes("Continue Active CloudCode Session"));
  assert.ok(remoteUi.includes("handoff-continue"));
  assert.ok(remoteUi.includes("Universal Clipboard"));
  assert.ok(remoteUi.includes("clipboard/push"));
  assert.ok(remoteUi.includes("clip-to-studio"));
});

test("CloudConnect Go handlers accept clipboard/push and session/continue", () => {
  const handlers = readDist("../../internal/cloudconnect/handlers.go");
  assert.ok(handlers.includes('case "clipboard/push"'));
  assert.ok(handlers.includes('case "session/continue"'));
  assert.ok(handlers.includes("cloudconnect:clipboard"));
});

test("App exposes ListCheckpoints + ReadSkill for Spotlight & Quick Look", () => {
  const builtinTools = readDist("../../builtin_tools.go");
  assert.ok(builtinTools.includes("func (a *App) ListCheckpoints"));
  assert.ok(builtinTools.includes("func (a *App) ReadSkill"));
});
