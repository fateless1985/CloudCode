// SPDX-License-Identifier: MIT
// CloudCode Desktop OSS - Protocol Parser, Prompt Builder & Feedback Formatter

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.CloudCodeProtocol = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function () {
  "use strict";

  const FEEDBACK_MARKER = "[CloudCode Tool Output]";
  const MAX_FEEDBACK_TEXT_LEN = 16000;

  const AI_PLATFORMS = Object.freeze([
    {
      id: "gemini",
      name: "Google Gemini",
      category: "Assistant",
      url: "https://gemini.google.com/app",
      hostPatterns: ["gemini.google.com"]
    },
    {
      id: "aistudio",
      name: "Google AI Studio",
      category: "Workspace",
      url: "https://aistudio.google.com/",
      hostPatterns: ["aistudio.google.com"]
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      category: "Assistant",
      url: "https://chatgpt.com/",
      hostPatterns: ["chatgpt.com", "chat.openai.com"]
    },
    {
      id: "claude",
      name: "Claude",
      category: "Assistant",
      url: "https://claude.ai/",
      hostPatterns: ["claude.ai"]
    },
    {
      id: "arena",
      name: "LMArena / Arena",
      category: "Arena",
      url: "https://lmarena.ai/",
      hostPatterns: ["arena.ai", "*.arena.ai", "lmarena.ai", "*.lmarena.ai"]
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      category: "Assistant",
      url: "https://chat.deepseek.com/",
      hostPatterns: ["chat.deepseek.com"]
    },
    {
      id: "kimi",
      name: "Kimi",
      category: "Assistant",
      url: "https://www.kimi.ai/",
      hostPatterns: ["www.kimi.ai", "kimi.ai", "*.kimi.ai", "www.kimi.com", "kimi.com", "*.kimi.com", "kimi.moonshot.cn"]
    },
    {
      id: "qwen",
      name: "Qwen Chat",
      category: "Assistant",
      url: "https://chat.qwen.ai/",
      hostPatterns: ["chat.qwen.ai", "chat.qwenlm.ai", "qwen.ai", "www.qwen.ai", "*.qwen.ai"]
    },
    {
      id: "grok",
      name: "Grok",
      category: "Assistant",
      url: "https://grok.com/",
      hostPatterns: ["grok.com", "*.grok.com", "x.com/i/grok"]
    },
    {
      id: "mistral",
      name: "Mistral Le Chat",
      category: "Assistant",
      url: "https://chat.mistral.ai/",
      hostPatterns: ["chat.mistral.ai"]
    },
    {
      id: "perplexity",
      name: "Perplexity",
      category: "Search AI",
      url: "https://www.perplexity.ai/",
      hostPatterns: ["www.perplexity.ai", "perplexity.ai"]
    },
    {
      id: "zai",
      name: "Z.ai",
      category: "Assistant",
      url: "https://chat.z.ai/",
      hostPatterns: ["chat.z.ai", "www.z.ai", "z.ai", "chatglm.cn", "www.chatglm.cn"]
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      category: "Gateway",
      url: "https://openrouter.ai/chat",
      hostPatterns: ["openrouter.ai"]
    },
    {
      id: "poe",
      name: "Poe",
      category: "Aggregator",
      url: "https://poe.com/",
      hostPatterns: ["poe.com"]
    },
    {
      id: "copilot",
      name: "Microsoft Copilot",
      category: "Assistant",
      url: "https://copilot.microsoft.com/",
      hostPatterns: ["copilot.microsoft.com"]
    },
    {
      id: "huggingchat",
      name: "HuggingChat",
      category: "Open Models",
      url: "https://huggingface.co/chat/",
      hostPatterns: ["huggingface.co/chat"]
    },
    {
      id: "meta",
      name: "Meta AI",
      category: "Assistant",
      url: "https://www.meta.ai/",
      hostPatterns: ["www.meta.ai", "meta.ai"]
    },
    {
      id: "manus",
      name: "Manus",
      category: "Agent",
      url: "https://manus.im/",
      hostPatterns: ["manus.im", "*.manus.im"]
    },
    {
      id: "minimax",
      name: "MiniMax",
      category: "Assistant",
      url: "https://chat.minimax.io/",
      hostPatterns: ["chat.minimax.io", "agent.minimax.io", "www.minimax.io"]
    }
  ]);

  function isHexDigit(ch) {
    return (ch >= "0" && ch <= "9") || (ch >= "a" && ch <= "f") || (ch >= "A" && ch <= "F");
  }

  function isAlpha(ch) {
    return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
  }

  function isSmartDoubleQuote(ch) {
    return ch === "\u201c" || ch === "\u201d" || ch === "\u201e" || ch === "\u201f";
  }

  function nextNonSpaceChar(str, startIdx) {
    for (let i = startIdx; i < str.length; i += 1) {
      const c = str[i];
      if (c !== " " && c !== "\t" && c !== "\r" && c !== "\n") {
        return c;
      }
    }
    return "";
  }

  function repairLooseJSONText(input) {
    const src = String(input || "").trim();
    const out = [];
    let i = 0;

    while (i < src.length) {
      const ch = src[i];

      // Strip line comments outside strings
      if (ch === "/" && src[i + 1] === "/") {
        i += 2;
        while (i < src.length && src[i] !== "\n") {
          i += 1;
        }
        continue;
      }

      // Strip block comments outside strings
      if (ch === "/" && src[i + 1] === "*") {
        i += 2;
        while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
          i += 1;
        }
        if (i < src.length) {
          i += 2;
        }
        continue;
      }

      // Normalize smart double quotes used as JSON string delimiters
      if (ch === '"' || isSmartDoubleQuote(ch)) {
        const openedWithSmart = ch !== '"';
        out.push('"');
        i += 1;

        // Detect unescaped Windows drive path right at string start, e.g. "C:\Users\new"
        const looksLikeUnescapedWinDrive =
          i + 2 < src.length &&
          isAlpha(src[i]) &&
          src[i + 1] === ":" &&
          src[i + 2] === "\\" &&
          src[i + 3] !== "\\";

        while (i < src.length) {
          const sCh = src[i];

          if (sCh === '"') {
            out.push('"');
            i += 1;
            break;
          }

          if (isSmartDoubleQuote(sCh)) {
            const after = nextNonSpaceChar(src, i + 1);
            if (openedWithSmart || after === "," || after === "}" || after === "]" || after === ":" || after === "") {
              out.push('"');
              i += 1;
              break;
            }
            out.push(sCh);
            i += 1;
            continue;
          }

          if (sCh === "\r") {
            if (src[i + 1] === "\n") {
              i += 1;
            }
            out.push("\\n");
            i += 1;
            continue;
          }

          if (sCh === "\n") {
            out.push("\\n");
            i += 1;
            continue;
          }

          if (sCh === "\t") {
            out.push("\\t");
            i += 1;
            continue;
          }

          if (sCh === "\\") {
            const next = src[i + 1];
            if (next === undefined) {
              out.push("\\\\");
              i += 1;
              break;
            }

            if (looksLikeUnescapedWinDrive) {
              if (next === "\\") {
                out.push("\\\\");
                i += 2;
                continue;
              }
              if (next === '"') {
                const afterQuote = nextNonSpaceChar(src, i + 2);
                if (afterQuote === "," || afterQuote === "}" || afterQuote === "]" || afterQuote === ":" || afterQuote === "") {
                  out.push('\\\\"');
                  i += 2;
                  break;
                }
              }
              out.push("\\\\");
              i += 1;
              continue;
            }

            const validSimpleEscape =
              next === '"' ||
              next === "\\" ||
              next === "/" ||
              next === "b" ||
              next === "f" ||
              next === "n" ||
              next === "r" ||
              next === "t";

            const validUnicodeEscape =
              next === "u" &&
              i + 5 < src.length &&
              isHexDigit(src[i + 2]) &&
              isHexDigit(src[i + 3]) &&
              isHexDigit(src[i + 4]) &&
              isHexDigit(src[i + 5]);

            if (validSimpleEscape || validUnicodeEscape) {
              out.push("\\", next);
              i += 2;
            } else {
              // Repair invalid escape sequence such as C:\Users\... -> C:\\Users\\...
              out.push("\\\\", next);
              i += 2;
            }
            continue;
          }

          out.push(sCh);
          i += 1;
        }
        continue;
      }

      out.push(ch);
      i += 1;
    }

    // Second pass: strip trailing commas before } or ] outside strings
    const pass1 = out.join("");
    const pass2 = [];
    let inString = false;
    let escaped = false;

    for (let j = 0; j < pass1.length; j += 1) {
      const c = pass1[j];
      if (inString) {
        pass2.push(c);
        if (escaped) {
          escaped = false;
        } else if (c === "\\") {
          escaped = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }

      if (c === '"') {
        inString = true;
        pass2.push(c);
        continue;
      }

      if (c === ",") {
        const nextSig = nextNonSpaceChar(pass1, j + 1);
        if (nextSig === "}" || nextSig === "]") {
          continue;
        }
      }

      pass2.push(c);
    }

    return pass2.join("");
  }

  function parseLooseJSON(raw) {
    if (typeof raw !== "string") {
      return { ok: false, value: null, error: "Input must be a string" };
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, value: null, error: "Empty JSON input" };
    }

    try {
      return { ok: true, value: JSON.parse(trimmed), error: null };
    } catch (_) {
      // Fall through to loose repair pass
    }

    try {
      const repaired = repairLooseJSONText(trimmed);
      const value = JSON.parse(repaired);
      return { ok: true, value, error: null };
    } catch (err) {
      return {
        ok: false,
        value: null,
        error: err && err.message ? err.message : String(err)
      };
    }
  }

  function fnv1aHex(str) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  function stableStringify(val) {
    if (val === null || typeof val !== "object") {
      return JSON.stringify(val);
    }
    if (Array.isArray(val)) {
      return `[${val.map((item) => stableStringify(item)).join(",")}]`;
    }
    const keys = Object.keys(val).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(val[k])}`).join(",")}}`;
  }

  function splitTopLevelObjects(text) {
    const chunks = [];
    let depth = 0;
    let start = -1;
    let inString = false;
    let escaped = false;

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"' || isSmartDoubleQuote(ch)) {
          inString = false;
        }
        continue;
      }
      if (ch === '"' || isSmartDoubleQuote(ch)) {
        inString = true;
        continue;
      }
      if (ch === "{") {
        if (depth === 0) {
          start = i;
        }
        depth += 1;
      } else if (ch === "}") {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0 && start !== -1) {
            chunks.push(text.slice(start, i + 1));
            start = -1;
          }
        }
      }
    }
    return chunks;
  }

  function normalizeParsedJsonCall(obj, raw, requireToolKey) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      return null;
    }
    const rawTool = typeof obj.tool === "string"
      ? obj.tool
      : (!requireToolKey && typeof obj.name === "string" ? obj.name : "");
    const tool = rawTool.trim();
    if (!tool || /[<>]/.test(tool) || tool.toLowerCase() === "tool_name") {
      return null;
    }
    const server = typeof obj.server === "string" ? obj.server.trim() : "";
    let args = {};
    if (obj.arguments && typeof obj.arguments === "object" && !Array.isArray(obj.arguments)) {
      args = obj.arguments;
    } else if (obj.args && typeof obj.args === "object" && !Array.isArray(obj.args)) {
      args = obj.args;
    } else if (obj.params && typeof obj.params === "object" && !Array.isArray(obj.params)) {
      args = obj.params;
    }
    return { kind: "json", tool, server, arguments: args, raw };
  }

  function stripLeadingLineNumbers(text) {
    return String(text || "")
      .replace(/^[ \t]*\d{1,5}[ \t]+(?=[{"[\]}a-zA-Z0-9_-])/gm, "")
      .replace(/^[ \t]*\d{1,5}[ \t]*\r?\n(?=[ \t]*[{[\]}])/gm, "");
  }

  function parseJsonBlockToCalls(body, rawBlock, requireToolKey) {
    const candidates = [String(body || "")];
    const stripped = stripLeadingLineNumbers(body);
    if (stripped !== body) {
      candidates.push(stripped);
    }

    for (const candidate of candidates) {
      const parsed = parseLooseJSON(candidate);
      if (parsed.ok) {
        if (Array.isArray(parsed.value)) {
          return parsed.value
            .map((item) => normalizeParsedJsonCall(item, rawBlock, requireToolKey))
            .filter(Boolean);
        }
        const single = normalizeParsedJsonCall(parsed.value, rawBlock, requireToolKey);
        return single ? [single] : [];
      }

      // Fallback: try splitting multiple adjacent JSON objects inside a single block
      const objects = splitTopLevelObjects(candidate);
      if (objects.length > 0) {
        const results = [];
        for (const chunk of objects) {
          const sub = parseLooseJSON(chunk);
          if (sub.ok) {
            const item = normalizeParsedJsonCall(sub.value, chunk, requireToolKey);
            if (item) {
              results.push(item);
            }
          }
        }
        if (results.length > 0) {
          return results;
        }
      }
    }
    return [];
  }

  function extractToolCalls(text) {
    if (typeof text !== "string" || !text.trim()) {
      return [];
    }
    if (text.includes(FEEDBACK_MARKER)) {
      return [];
    }

    const rawCalls = [];
    const blockPattern =
      /```([a-zA-Z0-9_:-]*)[ \t]*\r?\n([\s\S]*?)```|```(cloudcode|json|jsonc|luau:run|lua:run)[ \t]+([^\r\n`]+)```|###LUA###([\s\S]*?)###END_LUA###/gi;

    let match;
    while ((match = blockPattern.exec(text)) !== null) {
      const fullMatch = match[0];

      // Case 1 or 2: fenced code block
      if (match[1] !== undefined || match[3] !== undefined) {
        const tag = String(match[1] !== undefined ? match[1] : match[3]).trim().toLowerCase();
        const body = String(match[2] !== undefined ? match[2] : match[4]);

        if (tag === "cloudcode" || tag === "cloudcode:call" || tag === "cloudcode:json") {
          const found = parseJsonBlockToCalls(body, fullMatch, false);
          for (const c of found) {
            rawCalls.push(c);
          }
        } else if (tag === "json" || tag === "jsonc" || tag === "tool" || tag === "mcp" || tag === "call" || tag === "") {
          const found = parseJsonBlockToCalls(body, fullMatch, true);
          for (const c of found) {
            rawCalls.push(c);
          }
        } else if (tag === "luau:run" || tag === "lua:run") {
          const code = body.replace(/^\r?\n/, "").replace(/\s+$/, "");
          if (code.trim()) {
            rawCalls.push({
              kind: "luau",
              tool: "execute_luau",
              server: "",
              arguments: { code },
              raw: fullMatch
            });
          }
        }
        continue;
      }

      // Case 3: ###LUA### ... ###END_LUA###
      if (match[5] !== undefined) {
        const code = String(match[5]).replace(/^\r?\n/, "").replace(/\s+$/, "");
        if (code.trim()) {
          rawCalls.push({
            kind: "luau",
            tool: "execute_luau",
            server: "",
            arguments: { code },
            raw: fullMatch
          });
        }
      }
    }

    const seenOccurrences = new Map();
    return rawCalls.map((call, index) => {
      const baseKey = `${call.kind}|${call.server}|${call.tool}|${stableStringify(call.arguments)}`;
      const occurrence = seenOccurrences.get(baseKey) || 0;
      seenOccurrences.set(baseKey, occurrence + 1);
      const hash = fnv1aHex(`${baseKey}#${occurrence}`);
      return {
        id: `cc_${index}_${hash}`,
        hash,
        kind: call.kind,
        tool: call.tool,
        server: call.server,
        arguments: call.arguments,
        raw: call.raw
      };
    });
  }

  function summarizeToolParams(inputSchema) {
    if (!inputSchema || typeof inputSchema !== "object") {
      return "none";
    }
    const props = inputSchema.properties && typeof inputSchema.properties === "object"
      ? inputSchema.properties
      : {};
    const requiredSet = new Set(Array.isArray(inputSchema.required) ? inputSchema.required : []);
    const keys = Object.keys(props);
    if (keys.length === 0) {
      return "none";
    }
    return keys
      .slice(0, 8)
      .map((k) => {
        const type = props[k] && props[k].type ? `:${props[k].type}` : "";
        return `${k}${requiredSet.has(k) ? "*" : ""}${type}`;
      })
      .join(", ") + (keys.length > 8 ? ", ..." : "");
  }

  function buildSystemPrompt(tools = [], skills = [], vaultSummary = null) {
    const toolList = Array.isArray(tools) ? tools : [];
    const skillList = Array.isArray(skills) ? skills : [];

    const hasStudio3D = toolList.some((t) => t && t.name === "studio3d_build");
    const hasCloudVault = toolList.some((t) => t && t.name === "cloud_vault_recommend");
    const hasSkillsTool = toolList.some((t) => t && t.name === "skill_read");
    const hasLocalVault = toolList.some((t) => t && t.name === "local_vault_save");

    const hasRobloxStudio = toolList.some((t) => t && (t.name === "execute_luau" || t.name === "run_code" || t.name === "list_roblox_studios"));
    const hasCloudAgent = toolList.some((t) => t && typeof t.name === "string" && t.name.startsWith("agent_"));

    const lines = [
      "# CloudCode MCP Execution Bridge (LIVE)",
      "",
      "HOW THIS WORKS (READ CAREFULLY):",
      "- The **CloudCode browser extension is actively running on this web page right now** and connected to the user's local CloudCode Desktop OSS app.",
      "- You do **NOT** have native invisible tool calling here. Instead, whenever you print a visible fenced `cloudcode` or `luau:run` code block in your **final visible reply**, the browser extension automatically intercepts it, runs the real local tool on the user's PC, and immediately sends the real result back to you in the next message starting with `[CloudCode Tool Output]`.",
      "- **NEVER** say \"I don't have a live connection\", \"I cannot access your local Roblox Studio\", or \"I have initiated a tool call / waiting for output\" without actually printing the visible fenced block right inside your final reply! Hidden thinking/reasoning blocks cannot be seen by the extension.",
      "",
      "## Initial Handshake Rule (CRITICAL)",
      "- If this message was sent on its own (before the user asked for any task), reply with **ONE short confirmation sentence** (e.g., \"CloudCode ready! What would you like to build?\") and **DO NOT emit any tool blocks or build anything yet**.",
      "- If the user asks whether you are connected to Roblox Studio, immediately emit a visible `cloudcode` block calling `list_roblox_studios` (or `get_studio_state`) so the extension returns live status.",
      "",
      "## Execution Formats (Must Appear in Your Final Visible Reply)",
      "1. Any MCP tool call (valid JSON with double quotes; escape backslashes or use forward slashes):",
      "```cloudcode",
      '{"tool": "<tool_name>", "arguments": { "param": "value" }}',
      "```",
      "",
      "2. Direct Luau execution in Roblox Studio (`studio_id` and `datamodel_type: \"Edit\"` are auto-filled by the bridge if omitted):",
      "```luau:run",
      "--!strict",
      'print("Hello from CloudCode")',
      "```",
      "",
      "## Do It Yourself — No Manual Copy-Paste (CRITICAL)",
      "- **NEVER** tell the user to copy-paste scripts, open Command Bar, or manually create Parts/Scripts/UI in Roblox Studio.",
      "- **NEVER** output plain ` ```lua ` or ` ```luau ` code blocks when implementing a request — plain blocks are NOT executed by the extension. ALWAYS execute changes yourself using visible ` ```luau:run ` or ` ```cloudcode ` JSON blocks so CloudCode applies them live in Roblox Studio.",
      "- After printing visible tool block(s), stop and wait for the `[CloudCode Tool Output]` message before claiming the action succeeded.",
      "- Only call tools listed below (or `luau:run` for Roblox Studio Luau).",
      "- Keep JSON arguments valid and concise."
    ];

    if (hasRobloxStudio) {
      lines.push(
        "- **Roblox Studio First (Default Target)**: For ANY Roblox request (parts, scripts, abilities, VFX, UI, maps, inspecting/editing a Roblox place), ALWAYS use Roblox Studio tools (`luau:run` / `execute_luau`, `list_roblox_studios`, `search_game_tree`, `screen_capture`). The bridge automatically supplies the active `studio_id` and `datamodel_type: \"Edit\"` when omitted."
      );
    }
    if (hasCloudAgent) {
      lines.push(
        "- **Cloud Agent (FULL COMPUTER ACCESS — ON)**: The user enabled Cloud Agent. Beyond Roblox Studio you may now run shell commands on their PC (`agent_run_command`), capture the screen (`agent_screenshot`), record it (`agent_screen_record_start` / `agent_screen_record_stop`), and read/write files (`agent_list_dir`, `agent_read_file`, `agent_write_file`) — with their explicit permission. Use them for real computer tasks (checking software, running scripts, ffmpeg, git, opening/inspecting files), state what you are about to run before each call, and prefer the least invasive command that works."
      );
    }
    if (hasStudio3D) {
      lines.push(
        "- **CloudCode 3D Studio (Opt-In ONLY)**: **NEVER** call `studio3d_*` tools unless the user **explicitly** asks for \"CloudCode 3D\", \"3D Studio\", or a standalone 3D mesh/GLB/OBJ/Blender export. When explicitly asked for 3D Studio, use high-poly parametric/sculpted primitives (`type: \"tree\"`, `\"vehicle\"`, `\"architecture\"`, `\"weapon\"`, `loft`/`sweep`/`hollowRevolve`, or procedural `script`) and verify with `studio3d_render`."
      );
    }
    if (hasCloudVault) {
      lines.push(
        "- **Cloud Vault (Zero-Download)**: Call `cloud_vault_recommend` or `cloud_vault_search` when building complex systems, models, maps, or UI to pull real guides (`cloud_vault_read`), reference images (`cloud_vault_image`), and assets (`cloud_vault_extract`)."
      );
    }
    if (hasSkillsTool) {
      lines.push(
        "- **Local Skills (Mix & Combine)**: Use `skill_list`, `skill_search`, and `skill_read` on demand when you need domain guidelines (map/environment design + Blender asset pipeline, faceted creature modeling/anatomy/rigging, weather VFX, Luau, UI styles, animation/VFX, stud modeling, 3D Studio). For complex requests like building a map, combine `roblox-map-environment-design.md` with complementary skills (`stud-modeling-basics.md`, `roblox-weather-vfx.md`, `roblox-animation-vfx.md`); for stylized/faceted creatures, pets, dragons, or bosses, combine `creature-faceted-workflow.md`, `creature-heads-fur-accessories.md`, and `creature-hydra-rigging-pipeline.md` alongside Cloud Vault references."
      );
    }
    if (hasLocalVault) {
      lines.push(
        "- **Local Vault & Checkpoints**: Save reusable models/plans with `local_vault_save` / `local_vault_search` and create safety snapshots with `checkpoint_save` / `checkpoint_load`."
      );
    }
    lines.push("");

    if (vaultSummary && typeof vaultSummary === "object" && Number(vaultSummary.totalFiles) > 0) {
      const sourceNames = Array.isArray(vaultSummary.sources)
        ? vaultSummary.sources.map((s) => `${s.label} (${Number(s.fileCount || 0).toLocaleString()} files)`).join(", ")
        : "";
      lines.push(
        "## Connected Cloud Vault",
        `- Live streaming library ready: **${Number(vaultSummary.totalFiles).toLocaleString()} files** across ${sourceNames || "configured packs"} (0 MB bulk download). Call \`cloud_vault_recommend\` or \`cloud_vault_search\` to pull guides, reference renders, icons, or 3D assets before modeling.`,
        ""
      );
    }

    lines.push(`## Available Tools (${toolList.length})`);
    lines.push("- **NEVER** invoke native web-chat function calling or treat server group names (like `cloudcode-3d` or `roblox`) as tool names; ALWAYS use the exact tool name inside a visible fenced `cloudcode` JSON block.");
    if (toolList.length === 0) {
      lines.push("- No live MCP tools are currently discovered. Verify that CloudCode Desktop is running and an MCP server is active.");
    } else {
      const grouped = new Map();
      for (const tool of toolList) {
        if (!tool || !tool.name) {
          continue;
        }
        const groupKey = tool.server || "general";
        if (!grouped.has(groupKey)) grouped.set(groupKey, []);
        grouped.get(groupKey).push(tool);
      }
      for (const [groupName, groupTools] of grouped.entries()) {
        lines.push(`### Group: ${groupName}`);
        for (const tool of groupTools) {
          const desc = typeof tool.description === "string"
            ? tool.description.replace(/\s+/g, " ").trim().slice(0, 140)
            : "";
          const params = summarizeToolParams(tool.inputSchema);
          lines.push(`- \`${tool.name}\` (${params})${desc ? `: ${desc}` : ""}`);
        }
      }
    }

    const activeSkills = skillList.filter((s) => {
      if (typeof s === "string") {
        return s.trim().length > 0;
      }
      return s && (typeof s.content === "string" ? s.content.trim().length > 0 : typeof s.preview === "string");
    });

    if (activeSkills.length > 0) {
      lines.push("", "## Attached Skills");
      for (const skill of activeSkills) {
        if (typeof skill === "string") {
          lines.push("", skill.trim());
          continue;
        }
        const title = skill.name || skill.filename || "Skill";
        const body = (skill.content || skill.preview || "").trim();
        lines.push("", `### ${title}`, body);
      }
    }

    return lines.join("\n").trim();
  }

  function stripDataUrlPrefix(b64) {
    const s = String(b64 || "").trim();
    const match = /^data:([^;]+);base64,(.+)$/i.exec(s);
    return match ? { data: match[2].trim(), mimeType: match[1].trim() } : { data: s, mimeType: "" };
  }

  function normalizeToolResult(result) {
    const res = result && typeof result === "object" ? result : {};
    const images = [];
    const textParts = [];

    if (Array.isArray(res.images)) {
      for (const img of res.images) {
        if (img && typeof img.data === "string" && img.data.trim()) {
          const stripped = stripDataUrlPrefix(img.data);
          images.push({
            data: stripped.data,
            mimeType: img.mimeType || stripped.mimeType || "image/png"
          });
        }
      }
    }

    // Locate MCP content array from normalized result, CallToolResult.output, or raw MCP payload
    const candidateOutputs = [
      res.output,
      res.raw && res.raw.output,
      res.raw,
      res
    ];

    let parsedContentBlocks = false;
    for (const candidate of candidateOutputs) {
      if (candidate && typeof candidate === "object" && Array.isArray(candidate.content)) {
        parsedContentBlocks = true;
        for (const item of candidate.content) {
          if (!item || typeof item !== "object") {
            continue;
          }
          if (item.type === "text" && typeof item.text === "string" && item.text.trim()) {
            textParts.push(item.text);
          } else if (item.type === "image" && typeof item.data === "string" && item.data.trim() && images.length === 0) {
            const stripped = stripDataUrlPrefix(item.data);
            images.push({
              data: stripped.data,
              mimeType: item.mimeType || stripped.mimeType || "image/png"
            });
          } else if (
            item.type === "resource" &&
            item.resource &&
            typeof item.resource.blob === "string" &&
            typeof item.resource.mimeType === "string" &&
            item.resource.mimeType.startsWith("image/") &&
            images.length === 0
          ) {
            const stripped = stripDataUrlPrefix(item.resource.blob);
            images.push({
              data: stripped.data,
              mimeType: item.resource.mimeType
            });
          } else if (item.type === "resource" && item.resource && typeof item.resource.text === "string") {
            textParts.push(item.resource.text);
          }
        }
        break;
      }
    }

    let text = typeof res.text === "string" && res.text.trim()
      ? res.text.trim()
      : textParts.join("\n").trim();

    if (!text && !parsedContentBlocks) {
      if (typeof result === "string") {
        text = result.trim();
      } else if (typeof res.output === "string") {
        text = res.output.trim();
      } else if (res.output && typeof res.output === "object" && Object.keys(res.output).length > 0) {
        try {
          text = JSON.stringify(res.output, null, 2);
        } catch (_) {
          text = String(res.output);
        }
      }
    }

    const isError =
      res.ok === false ||
      res.isError === true ||
      Boolean(res.output && res.output.isError === true) ||
      Boolean(res.error);

    return {
      ok: !isError,
      text,
      images,
      error: typeof res.error === "string" ? res.error : "",
      durationMs: Number.isFinite(res.durationMs) ? res.durationMs : null
    };
  }

  function formatToolFeedback(call, result) {
    const toolName = (call && call.tool) || (result && result.tool) || "tool";
    const norm = normalizeToolResult(result);
    const status = norm.ok ? "OK" : "ERROR";
    const durationStr = norm.durationMs !== null ? ` (${norm.durationMs}ms)` : "";
    const header = `${FEEDBACK_MARKER} ${toolName} — ${status}${durationStr}`;

    let body = norm.text;
    if (!norm.ok && norm.error) {
      body = body ? `Error: ${norm.error}\n${body}` : `Error: ${norm.error}`;
    } else if (!body) {
      body = norm.images.length > 0
        ? "Completed successfully (see attached image)."
        : "Completed successfully (no output).";
    }

    if (body.length > MAX_FEEDBACK_TEXT_LEN) {
      const extra = body.length - MAX_FEEDBACK_TEXT_LEN;
      body = `${body.slice(0, MAX_FEEDBACK_TEXT_LEN)}\n... [truncated ${extra} chars]`;
    }

    const lines = [header, body];
    if (norm.images.length > 0) {
      lines.push(`[Attached ${norm.images.length} image${norm.images.length > 1 ? "s" : ""}]`);
    }
    lines.push("[CloudCode: To run your next step automatically, emit a visible ```cloudcode or ```luau:run block — do NOT ask the user to copy-paste.]");

    return {
      text: lines.join("\n"),
      images: norm.images
    };
  }

  return {
    FEEDBACK_MARKER,
    AI_PLATFORMS,
    parseLooseJSON,
    extractToolCalls,
    buildSystemPrompt,
    formatToolFeedback,
    normalizeToolResult
  };
});
