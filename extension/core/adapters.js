// SPDX-License-Identifier: MIT
// CloudCode Desktop OSS - Multi-Platform Web AI DOM Adapters

(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.CloudCodeAdapters = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function (root) {
  "use strict";

  const elementIds = new WeakMap();
  let nextElementCounter = 1;
  let lastAttachmentAt = 0;

  function getStableElementId(el, prefix) {
    if (!el || typeof el !== "object") {
      return `${prefix}_0`;
    }
    const attrId =
      (typeof el.getAttribute === "function" &&
        (el.getAttribute("data-message-id") ||
          el.getAttribute("data-turn-id") ||
          el.getAttribute("id"))) ||
      "";
    if (attrId && attrId.trim()) {
      return `${prefix}_${attrId.trim()}`;
    }
    let assigned = elementIds.get(el);
    if (!assigned) {
      assigned = `${prefix}_${nextElementCounter++}`;
      elementIds.set(el, assigned);
    }
    return assigned;
  }

  function matchHostPattern(hostname, pathname, pattern) {
    const clean = String(pattern || "").toLowerCase().trim();
    if (!clean) {
      return false;
    }
    const slashIdx = clean.indexOf("/");
    const hostPat = slashIdx >= 0 ? clean.slice(0, slashIdx) : clean;
    const pathPrefix = slashIdx >= 0 ? clean.slice(slashIdx) : "";

    let hostMatched = false;
    if (hostPat.startsWith("*.")) {
      const bare = hostPat.slice(2);
      hostMatched = hostname === bare || hostname.endsWith(`.${bare}`);
    } else {
      hostMatched = hostname === hostPat;
    }
    if (!hostMatched) {
      return false;
    }
    if (pathPrefix) {
      return pathname === pathPrefix || pathname.startsWith(pathPrefix);
    }
    return true;
  }

  const SITE_CONFIGS = {
    gemini: {
      assistantSelectors: [
        "model-response",
        '[data-message-author-role="model"]',
        ".model-response-text"
      ],
      userSelectors: ["user-query", ".user-query-bubble-with-background", '[data-message-author-role="user"]'],
      thinkingSelectors: ["model-thoughts", ".thoughts-container", '[data-test-id*="thought" i]'],
      composerSelectors: [
        'rich-textarea .ql-editor[contenteditable="true"]',
        'div.ql-editor[contenteditable="true"]',
        '[role="textbox"][contenteditable="true"]'
      ],
      sendSelectors: [
        'button[aria-label*="Send" i]',
        'button[aria-label*="Mesaj gönder" i]',
        'button[aria-label*="İletiyi gönder" i]',
        'button[aria-label*="Gönder" i]',
        'button[aria-label*="Gonder" i]',
        "button.send-button",
        'button[mattooltip*="Send" i]',
        'button[mattooltip*="Gönder" i]'
      ],
      streamingSelectors: [
        'button[aria-label*="Stop" i]',
        'button[aria-label*="Durdur" i]',
        'button[aria-label*="Yanıtı durdur" i]',
        ".loading-indicator",
        "model-response[aria-busy='true']"
      ],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "quill" }
    },
    aistudio: {
      assistantSelectors: [
        'ms-chat-turn[data-turn-role="Model"]',
        '[data-turn-role="Model"]',
        ".model-prompt-container"
      ],
      userSelectors: [
        'ms-chat-turn[data-turn-role="User"]',
        '[data-turn-role="User"]',
        ".user-prompt-container",
        ".chat-turn-container.user"
      ],
      thinkingSelectors: ["ms-thought-chunk", ".thought-container", '[class*="thought" i]'],
      composerSelectors: [
        'ms-autosize-textarea textarea',
        'textarea[aria-label*="Type something" i]',
        "textarea"
      ],
      sendSelectors: [
        "ms-run-button button",
        "button.run-button",
        'button[aria-label*="Run" i]',
        'button[type="submit"]'
      ],
      streamingSelectors: ['button[aria-label*="Stop" i]', "ms-chat-turn .loading"],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    chatgpt: {
      assistantSelectors: ['[data-message-author-role="assistant"]'],
      userSelectors: ['[data-message-author-role="user"]'],
      thinkingSelectors: ['[data-testid*="reasoning" i]', ".agent-turn-thought", '[class*="thought" i]'],
      composerSelectors: [
        "#prompt-textarea",
        'div.ProseMirror[contenteditable="true"]',
        'textarea[data-id="root"]'
      ],
      sendSelectors: [
        "button#composer-submit-button",
        'button[data-testid="send-button"]',
        'button[data-testid="fruitjuice-send-button"]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="Gönder" i]',
        'button[aria-label*="Gonder" i]',
        'button[aria-label*="İleti" i]'
      ],
      streamingSelectors: [
        'button[data-testid="stop-button"]',
        'button[aria-label*="Stop generating" i]',
        'button[aria-label*="Stop" i]',
        'button[aria-label*="Durdur" i]',
        ".result-streaming"
      ],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "prosemirror" }
    },
    claude: {
      assistantSelectors: [
        '[data-testid="assistant-message"]',
        ".font-claude-response",
        ".font-claude-message"
      ],
      userSelectors: ['[data-testid="user-message"]', ".font-user-message"],
      thinkingSelectors: [
        '[data-testid*="thinking" i]',
        ".thinking-block",
        '[class*="thinking" i]'
      ],
      composerSelectors: [
        'div.ProseMirror[contenteditable="true"]',
        '[contenteditable="true"][aria-label*="Write your prompt" i]',
        '[contenteditable="true"]'
      ],
      sendSelectors: [
        'button[aria-label*="Send message" i]',
        'button[aria-label*="Send" i]',
        'button[type="submit"]'
      ],
      streamingSelectors: [
        '[data-is-streaming="true"]',
        'button[aria-label*="Stop response" i]',
        'button[aria-label*="Stop" i]'
      ],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "prosemirror" }
    },
    arena: {
      assistantSelectors: [
        '[data-testid="assistant-message"]',
        "main ol > li",
        "ol > li"
      ],
      userSelectors: ['[data-testid="user-message"]', '[class*="user-message" i]'],
      thinkingSelectors: [
        '[data-testid*="thought" i]',
        '[data-testid*="reasoning" i]',
        '[class*="thought-accordion" i]',
        '[class*="reasoning" i]'
      ],
      composerSelectors: [
        'textarea[placeholder*="Ask" i]',
        'textarea[placeholder*="Enter" i]',
        "textarea",
        'div.ProseMirror[contenteditable="true"]'
      ],
      sendSelectors: [
        'button[type="submit"]',
        'button[aria-label*="Send" i]',
        'button[data-testid="send-button"]'
      ],
      streamingSelectors: [
        'button[aria-label*="Stop" i]',
        'button[data-testid*="stop" i]',
        '[data-is-streaming="true"]',
        '[aria-busy="true"]'
      ],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    deepseek: {
      assistantSelectors: [
        '[data-role="assistant"]',
        ".ds-markdown",
        '[class*="assistant-message" i]'
      ],
      userSelectors: ['[data-role="user"]', ".ds-user-message", '[class*="user-message" i]'],
      thinkingSelectors: [".ds-think-content", '[class*="think-content" i]', '[class*="reasoning" i]'],
      composerSelectors: ["#chat-input", "textarea", '[contenteditable="true"]'],
      sendSelectors: ['div[role="button"][aria-disabled]', 'button[aria-label*="Send" i]', 'button[type="submit"]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[class*="stop" i]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    kimi: {
      assistantSelectors: [
        '[class*="segment-assistant" i]',
        '[class*="chat-message-assistant" i]',
        '[class*="assistant" i] [class*="markdown" i]',
        ".markdown-container",
        '[data-role="assistant"]'
      ],
      userSelectors: ['[class*="segment-user" i]', '[class*="chat-message-user" i]', '[data-role="user"]'],
      thinkingSelectors: ['[class*="think" i]', '[class*="reasoning" i]'],
      composerSelectors: [
        'div.chat-input-editor[contenteditable="true"]',
        '[data-lexical-editor="true"][contenteditable="true"]',
        '[contenteditable="true"][role="textbox"]',
        "textarea"
      ],
      sendSelectors: [
        "div.send-button-container",
        '[class*="send-button-container" i]',
        '[class*="send-button" i]',
        '[class*="sendBtn" i]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="发送"]',
        'button[type="submit"]'
      ],
      streamingSelectors: [
        '[class*="stop-button" i]',
        '[class*="stop-generate" i]',
        '[class*="stop" i] svg',
        'button[aria-label*="Stop" i]',
        'button[aria-label*="停止"]'
      ],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "lexical" }
    },
    qwen: {
      assistantSelectors: [
        ".response-message-content",
        '[class*="qwen-chat-message-assistant" i]',
        '[class*="assistant-message" i]',
        '[class*="response-message" i]',
        ".qwen-markdown",
        '[data-role="assistant"]'
      ],
      userSelectors: ['[class*="user-message" i]', '[class*="qwen-chat-message-user" i]', '[data-role="user"]'],
      thinkingSelectors: ['[class*="think" i]', '[class*="reasoning" i]'],
      composerSelectors: [
        'textarea[placeholder*="Ask Qwen" i]',
        'textarea[placeholder*="Qwen" i]',
        "#chat-input",
        "textarea.chat-input-textarea",
        '[class*="chat-input" i] textarea',
        '[class*="message-input" i] textarea',
        'div[contenteditable="true"][role="textbox"]',
        "textarea"
      ],
      sendSelectors: [
        "#send-message-button",
        'button[class*="send" i]',
        ".send-button",
        'button[aria-label*="Send" i]',
        'button[type="submit"]'
      ],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[class*="stop-generate" i]', 'button[class*="stop" i]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    grok: {
      assistantSelectors: [
        '[data-testid="assistant-message"]',
        ".message-bubble.assistant",
        '[class*="response-content" i]'
      ],
      userSelectors: ['[data-testid="user-message"]', ".message-bubble.user"],
      thinkingSelectors: ['[class*="thinking" i]', '[class*="reasoning" i]'],
      composerSelectors: ["textarea", 'div.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
      sendSelectors: ['button[aria-label*="Send" i]', 'button[type="submit"]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    mistral: {
      assistantSelectors: ['[data-message-author-role="assistant"]', '[data-testid*="assistant" i]', ".prose"],
      userSelectors: ['[data-message-author-role="user"]', '[data-testid*="user" i]'],
      thinkingSelectors: ['[class*="think" i]', '[class*="reasoning" i]'],
      composerSelectors: ["textarea", 'div.ProseMirror[contenteditable="true"]'],
      sendSelectors: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    perplexity: {
      assistantSelectors: ['[data-testid="answer"]', '[class*="answer-content" i]', ".prose"],
      userSelectors: ['[data-testid="query"]', "h1"],
      thinkingSelectors: ['[class*="thinking" i]', '[class*="reasoning" i]'],
      composerSelectors: ["textarea", '#ask-input[contenteditable="true"]', 'div.ProseMirror[contenteditable="true"]'],
      sendSelectors: ['button[aria-label*="Submit" i]', 'button[aria-label*="Send" i]', 'button[type="submit"]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: false, composer: "textarea" }
    },
    zai: {
      assistantSelectors: ['[data-role="assistant"]', ".chat-assistant", ".markdown-prose"],
      userSelectors: ['[data-role="user"]', ".chat-user"],
      thinkingSelectors: ['[class*="think" i]', '[class*="reasoning" i]'],
      composerSelectors: ["#chat-input", "textarea", '[contenteditable="true"]'],
      sendSelectors: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    openrouter: {
      assistantSelectors: ['[data-role="assistant"]', '[data-testid*="assistant" i]', ".prose"],
      userSelectors: ['[data-role="user"]', '[data-testid*="user" i]'],
      thinkingSelectors: ['[class*="reasoning" i]', '[class*="thought" i]'],
      composerSelectors: ["textarea", '[contenteditable="true"]'],
      sendSelectors: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    poe: {
      assistantSelectors: ['[class*="ChatMessage_botMessage" i]', '[class*="Message_botMessageBubble" i]', '[data-role="assistant"]'],
      userSelectors: ['[class*="ChatMessage_humanMessage" i]', '[data-role="user"]'],
      thinkingSelectors: ['[class*="thinking" i]'],
      composerSelectors: ["textarea", '[contenteditable="true"]'],
      sendSelectors: ['button[class*="send" i]', 'button[aria-label*="Send" i]'],
      streamingSelectors: ['button[class*="stop" i]', 'button[aria-label*="Stop" i]'],
      features: { images: true, autoSend: true, thinkingSeparation: false, composer: "textarea" }
    },
    copilot: {
      assistantSelectors: ['[data-content="ai-message"]', '[data-testid*="bot-message" i]', ".ac-textBlock"],
      userSelectors: ['[data-content="user-message"]', '[data-testid*="user-message" i]'],
      thinkingSelectors: ['[class*="think" i]', '[class*="reasoning" i]'],
      composerSelectors: ["#userInput", "textarea", '[contenteditable="true"]'],
      sendSelectors: ['button[aria-label*="Submit" i]', 'button[aria-label*="Send" i]'],
      streamingSelectors: ['button[aria-label*="Stop" i]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    huggingchat: {
      assistantSelectors: ['[data-testid="assistant-message"]', '[data-role="assistant"]', ".prose"],
      userSelectors: ['[data-testid="user-message"]', '[data-role="user"]'],
      thinkingSelectors: ['[class*="thought" i]', '[class*="reasoning" i]'],
      composerSelectors: ['textarea[placeholder*="Ask" i]', "textarea"],
      sendSelectors: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
      streamingSelectors: ['button[aria-label*="Stop" i]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    meta: {
      assistantSelectors: ['[data-testid*="assistant" i]', '[class*="assistant" i]', ".prose"],
      userSelectors: ['[data-testid*="user" i]', '[class*="user-message" i]'],
      thinkingSelectors: ['[class*="thought" i]', '[class*="reasoning" i]'],
      composerSelectors: ['div[contenteditable="true"][role="textbox"]', "textarea", 'div[contenteditable="true"]'],
      sendSelectors: ['button[aria-label*="Send" i]', '[role="button"][aria-label*="Send" i]', 'button[type="submit"]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: false, composer: "auto" }
    },
    manus: {
      assistantSelectors: ['[data-role="assistant"]', '[class*="assistant" i]', ".prose"],
      userSelectors: ['[data-role="user"]', '[class*="user-message" i]'],
      thinkingSelectors: ['[class*="thought" i]', '[class*="reasoning" i]'],
      composerSelectors: ["textarea", 'div.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
      sendSelectors: ['button[aria-label*="Send" i]', 'button[type="submit"]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    minimax: {
      assistantSelectors: ['[data-role="assistant"]', '[class*="assistant" i]', ".markdown-body", ".prose"],
      userSelectors: ['[data-role="user"]', '[class*="user" i]'],
      thinkingSelectors: ['[class*="think" i]', '[class*="reasoning" i]'],
      composerSelectors: ["textarea", 'div[contenteditable="true"][role="textbox"]', '[contenteditable="true"]'],
      sendSelectors: ['button[aria-label*="Send" i]', 'button[aria-label*="发送"]', '[class*="send-button" i]', 'button[type="submit"]'],
      streamingSelectors: ['button[aria-label*="Stop" i]', 'button[aria-label*="停止"]', '[aria-busy="true"]'],
      features: { images: true, autoSend: true, thinkingSeparation: true, composer: "textarea" }
    },
    universal: {
      assistantSelectors: [
        '[data-message-author-role="assistant"]',
        '[data-role="assistant"]',
        '[data-testid*="assistant" i]',
        "article .prose",
        ".markdown-body"
      ],
      userSelectors: ['[data-message-author-role="user"]', '[data-role="user"]', '[data-testid*="user" i]'],
      thinkingSelectors: ['[data-testid*="thought" i]', '[class*="thought" i]', '[class*="reasoning" i]'],
      composerSelectors: [
        'div.ProseMirror[contenteditable="true"]',
        'textarea[aria-label*="prompt" i]',
        "textarea",
        '[contenteditable="true"][role="textbox"]',
        '[contenteditable="true"]'
      ],
      sendSelectors: [
        'button[data-testid="send-button"]',
        "button.send-button",
        "div.send-button-container",
        '[class*="send-button-container" i]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="发送"]',
        'button[aria-label*="Gönder" i]',
        'button[aria-label*="Gonder" i]',
        'button[aria-label*="Submit" i]',
        'button[type="submit"]'
      ],
      streamingSelectors: [
        'button[aria-label*="Stop" i]',
        'button[aria-label*="停止"]',
        'button[aria-label*="Durdur" i]',
        'button[aria-label*="Yanıtı durdur" i]',
        'button[data-testid*="stop" i]',
        '[data-is-streaming="true"]',
        '[aria-busy="true"]',
        ".result-streaming"
      ],
      features: { images: true, autoSend: true, thinkingSeparation: false, composer: "auto" }
    }
  };

  function detectSite(url) {
    const targetUrl = typeof url === "string" && url.trim()
      ? url
      : (typeof location !== "undefined" ? location.href : "");

    let hostname = "";
    let pathname = "/";
    try {
      const parsed = new URL(targetUrl);
      hostname = parsed.hostname.toLowerCase();
      pathname = parsed.pathname || "/";
    } catch (_) {
      hostname = String(targetUrl || "").toLowerCase();
    }

    const platforms = root.CloudCodeProtocol && Array.isArray(root.CloudCodeProtocol.AI_PLATFORMS)
      ? root.CloudCodeProtocol.AI_PLATFORMS
      : [];

    for (const platform of platforms) {
      const patterns = Array.isArray(platform.hostPatterns) ? platform.hostPatterns : [];
      if (patterns.some((pat) => matchHostPattern(hostname, pathname, pat))) {
        const cfg = SITE_CONFIGS[platform.id] || SITE_CONFIGS.universal;
        return {
          id: platform.id,
          name: platform.name,
          supported: true,
          features: { ...cfg.features }
        };
      }
    }

    return {
      id: "universal",
      name: hostname || "Web Chat",
      supported: false,
      features: { ...SITE_CONFIGS.universal.features }
    };
  }

  let sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function setSleepImpl(fn) {
    if (typeof fn === "function") {
      sleepImpl = fn;
    } else {
      sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    }
  }

  function sleep(ms) {
    return sleepImpl(ms);
  }

  function isElementStyledVisible(el) {
    if (!el) {
      return false;
    }
    if (typeof getComputedStyle === "function") {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        return false;
      }
    }
    return true;
  }

  function isElementVisible(el) {
    if (!el || typeof el.getBoundingClientRect !== "function") {
      return false;
    }
    if (!isElementStyledVisible(el)) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function dedupeTopLevelElements(elements) {
    const unique = [];
    const seen = new Set();
    for (const el of elements) {
      if (!el || seen.has(el)) {
        continue;
      }
      seen.add(el);
      unique.push(el);
    }
    return unique.filter((el) => !unique.some((other) => other !== el && other.contains(el)));
  }

  function queryAllDeep(rootNode, selector, maxDepth = 4) {
    const results = [];
    if (!rootNode || typeof rootNode.querySelectorAll !== "function") {
      return results;
    }
    const seen = new Set();

    function isInjectedHostEl(el) {
      return Boolean(
        el &&
        el.id !== "cloudcode-hud-host" &&
        el.id !== "cloudcode-oss-host" &&
        el.id !== "cloudcode-ext-glass-svg" &&
        !(el.classList && typeof el.classList.contains === "function" && el.classList.contains("cc-snippet-host"))
      );
    }

    function collectFromRoot(node, depth) {
      if (!node || typeof node.querySelectorAll !== "function") {
        return;
      }
      try {
        const matched = node.querySelectorAll(selector);
        for (const el of matched) {
          if (el && isInjectedHostEl(el) && !seen.has(el)) {
            seen.add(el);
            results.push(el);
          }
        }
      } catch (_) {
        // Ignore invalid selector in older engines.
      }
      if (depth >= maxDepth) {
        return;
      }
      try {
        const allEls = node.querySelectorAll("*");
        for (const host of allEls) {
          if (host && host.shadowRoot && isInjectedHostEl(host)) {
            collectFromRoot(host.shadowRoot, depth + 1);
          }
        }
      } catch (_) {
        // Ignore shadow traversal failure.
      }
    }

    collectFromRoot(rootNode, 0);
    return results;
  }

  function queryFirstNonEmpty(doc, selectors) {
    for (const sel of selectors) {
      try {
        const found = Array.from(doc.querySelectorAll(sel));
        if (found.length > 0) {
          return found;
        }
      } catch (_) {
        // Ignore invalid selector in older engines.
      }
    }
    return [];
  }

  function detectCodeBlockLanguage(pre) {
    const codeEl = pre.querySelector("code, .cm-content") || pre;
    const classes = `${codeEl.className || ""} ${pre.className || ""}`;
    const langClass = /\b(?:language|lang)-([a-zA-Z0-9_:-]+)/i.exec(classes);
    if (langClass && langClass[1]) {
      return langClass[1].toLowerCase();
    }

    const attrLang =
      codeEl.getAttribute("data-language") ||
      pre.getAttribute("data-language") ||
      pre.getAttribute("data-lang") ||
      "";
    if (attrLang && attrLang.trim()) {
      return attrLang.trim().toLowerCase();
    }

    // Look for header sibling/child label up to 3 wrapper ancestors (covers Google AI Studio ms-code-block / Angular Material panels)
    const headerCandidates = [
      pre.previousElementSibling,
      pre.firstElementChild !== codeEl ? pre.firstElementChild : null
    ];
    let ancestor = pre.parentElement;
    for (let depth = 0; depth < 3 && ancestor; depth += 1) {
      if (ancestor.previousElementSibling) {
        headerCandidates.push(ancestor.previousElementSibling);
      }
      if (ancestor.firstElementChild && ancestor.firstElementChild !== pre && !ancestor.firstElementChild.contains(pre)) {
        headerCandidates.push(ancestor.firstElementChild);
      }
      ancestor = ancestor.parentElement;
    }
    for (const header of headerCandidates) {
      if (!header || header === pre || header === codeEl || header.contains(codeEl)) {
        continue;
      }
      const labelSpan = header.querySelector("span, div, p") || header;
      const rawLabel = (labelSpan.textContent || "")
        .replace(/\b(copy(\s+code)?|kodu\s+kopyala|kopyala|download|expand|collapse)\b/gi, "")
        .replace(/[<>]/g, "")
        .trim()
        .toLowerCase();
      if (/^(cloudcode(?::call|:json)?|jsonc?|luau:run|lua:run|luau|lua)$/.test(rawLabel)) {
        return rawLabel;
      }
    }
    return "";
  }

  function stripLineNumberGutters(node) {
    if (!node || typeof node.querySelectorAll !== "function") return;
    const gutterSel = '.cm-gutters, .gutter, .line-numbers, .line-number, .lineno, .margin-view-overlays, td.hljs-ln-numbers, [class*="line-number" i], [class*="linenumber" i], [class*="gutter" i]';
    try {
      for (const g of Array.from(node.querySelectorAll(gutterSel))) {
        if (g && g !== node) {
          g.remove();
        }
      }
    } catch (_) {
      // Ignore selector error in minimal DOM mocks.
    }
  }

  function extractPreCodeText(pre) {
    // Support CodeMirror 6 (.cm-content > .cm-line) and Monaco (.view-lines > .view-line) code blocks
    const cmContent = pre.querySelector(".cm-content") || pre.querySelector(".view-lines");
    if (cmContent) {
      const cmLines = Array.from(cmContent.querySelectorAll(".cm-line"));
      const lines = cmLines.length > 0 ? cmLines : Array.from(cmContent.querySelectorAll(".view-line"));
      if (lines.length > 0) {
        return lines
          .map((line) => (line.textContent || "").replace(/\r\n/g, "\n"))
          .join("\n")
          .replace(/\n+$/, "");
      }
      return (cmContent.textContent || "").replace(/\r\n/g, "\n").replace(/\n+$/, "");
    }

    const codeEl = pre.querySelector("code");
    if (codeEl) {
      const codeClone = typeof codeEl.cloneNode === "function" ? codeEl.cloneNode(true) : codeEl;
      stripLineNumberGutters(codeClone);
      for (const br of Array.from(codeClone.querySelectorAll("br"))) {
        br.replaceWith("\n");
      }
      return (codeClone.textContent || "").replace(/\r\n/g, "\n").replace(/\n+$/, "");
    }

    // Fallback when <pre> wraps a header bar + body container without <code>
    const clonePre = typeof pre.cloneNode === "function" ? pre.cloneNode(true) : pre;
    stripLineNumberGutters(clonePre);
    const firstChild = clonePre.firstElementChild;
    if (firstChild && clonePre.children && clonePre.children.length >= 2) {
      const firstClean = (firstChild.textContent || "")
        .replace(/\b(copy(\s+code)?|kodu\s+kopyala|kopyala)\b/gi, "")
        .trim()
        .toLowerCase();
      if (!firstClean || /^(cloudcode(?::call|:json)?|jsonc?|luau:run|lua:run|luau|lua)$/.test(firstClean)) {
        firstChild.remove();
      }
    }
    for (const br of Array.from(clonePre.querySelectorAll("br"))) {
      br.replaceWith("\n");
    }
    return (clonePre.textContent || "").replace(/\r\n/g, "\n").replace(/\n+$/, "");
  }

  function replaceCodeBlocksWithFences(clone) {
    const preList = Array.from(clone.querySelectorAll("pre"));
    let editorList = [];
    try {
      editorList = Array.from(clone.querySelectorAll(".cm-editor, .monaco-editor"))
        .filter((ed) => !ed.closest || !ed.closest("pre"));
    } catch (_) {
      editorList = [];
    }
    const blocks = [...preList, ...editorList];

    for (const pre of blocks) {
      if (!pre.isConnected && !clone.contains(pre)) {
        continue;
      }
      let lang = detectCodeBlockLanguage(pre);
      const codeText = extractPreCodeText(pre);

      const trimmedCode = codeText.trim().replace(/^\d{1,5}\s+(?=[{[])/, "");
      if (!lang && (trimmedCode.startsWith("{") || trimmedCode.startsWith("[")) && root.CloudCodeProtocol) {
        const parsed = root.CloudCodeProtocol.parseLooseJSON(trimmedCode);
        const val = parsed.ok ? parsed.value : null;
        const looksLikeToolCall =
          (val && !Array.isArray(val) && typeof val.tool === "string") ||
          (Array.isArray(val) && val.some((item) => item && typeof item.tool === "string"));
        if (looksLikeToolCall) {
          lang = "json";
        }
      }

      const fenceNode = clone.ownerDocument.createTextNode(`\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`);

      // Remove adjacent code-block header bar if it only contained language label + copy button
      const prev = pre.previousElementSibling;
      if (prev && !prev.querySelector("pre, p, table, ul, ol")) {
        const prevClean = (prev.textContent || "")
          .replace(/\b(copy(\s+code)?|kodu\s+kopyala|kopyala)\b/gi, "")
          .trim()
          .toLowerCase();
        if (!prevClean || prevClean === lang) {
          prev.remove();
        }
      }

      pre.replaceWith(fenceNode);
    }
  }

  function stripArenaThinkingFromClone(clone) {
    let removedThinking = false;

    // 1. <details> blocks whose summary is Thought/Thinking/Reasoning
    for (const details of Array.from(clone.querySelectorAll("details"))) {
      const summary = details.querySelector("summary");
      const sumText = summary ? (summary.textContent || "").trim() : "";
      if (/^(thought\s+for\b|thoughts?\b|thinking\b|reasoning\b)/i.test(sumText)) {
        details.remove();
        removedThinking = true;
      }
    }

    // 2. Explicit thought/reasoning containers (never remove clone itself)
    const explicitSelectors = [
      '[data-testid*="thought" i]',
      '[data-testid*="reasoning" i]',
      '[aria-label*="thought" i]',
      '[aria-label*="thinking" i]',
      '[class*="thought-accordion" i]',
      '[class*="thinking-block" i]',
      '[class*="think-content" i]'
    ];
    for (const sel of explicitSelectors) {
      for (const node of Array.from(clone.querySelectorAll(sel))) {
        if (node === clone) {
          continue;
        }
        // Guard: do not remove a wrapper that also holds a separate main .prose answer outside it
        const totalProse = clone.querySelectorAll(".prose").length;
        const innerProse = node.querySelectorAll(".prose").length;
        if (totalProse > 0 && innerProse === totalProse && !node.closest("details")) {
          // Only strip if the node itself begins with "Thought for" and has a dedicated body inside
          const headText = (node.firstElementChild?.textContent || "").trim();
          if (!/^(thought\s+for\b|thinking\b)/i.test(headText)) {
            continue;
          }
        }
        node.remove();
        removedThinking = true;
      }
    }

    // 3. Accordion toggle buttons like "Thought for 8 seconds"
    for (const btn of Array.from(clone.querySelectorAll("button, [role='button']"))) {
      if (!clone.contains(btn)) {
        continue;
      }
      const label = (btn.textContent || "").replace(/\s+/g, " ").trim();
      if (!/^(thought\s+for\b|thoughts?\b|thinking\b)/i.test(label)) {
        continue;
      }
      removedThinking = true;

      const controlledId = btn.getAttribute("aria-controls");
      if (controlledId) {
        try {
          const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(controlledId) : controlledId;
          const panel = clone.querySelector(`#${escaped}`);
          if (panel && panel !== clone) {
            panel.remove();
          }
        } catch (_) {
          // Ignore invalid id selector.
        }
      }

      const wrapper = btn.parentElement;
      if (wrapper && wrapper !== clone) {
        const cloneProseCount = clone.querySelectorAll(".prose").length;
        const wrapperProseCount = wrapper.querySelectorAll(".prose").length;
        // If there is a separate real .prose reply outside wrapper, remove the entire thought wrapper cleanly
        if (cloneProseCount > wrapperProseCount) {
          wrapper.remove();
          continue;
        }
        // If wrapper contains both thought panel and main .prose reply, remove only the thought sibling
        const nextSib = btn.nextElementSibling;
        if (nextSib && !nextSib.querySelector(".prose") && cloneProseCount > 0) {
          nextSib.remove();
        }
      }
      btn.remove();
    }

    return removedThinking;
  }

  function stripGeneralThinkingFromClone(clone, thinkingSelectors) {
    let removedThinking = false;
    for (const sel of thinkingSelectors || []) {
      try {
        for (const node of Array.from(clone.querySelectorAll(sel))) {
          if (node !== clone) {
            node.remove();
            removedThinking = true;
          }
        }
      } catch (_) {
        // Ignore invalid selector.
      }
    }
    for (const details of Array.from(clone.querySelectorAll("details"))) {
      const summary = details.querySelector("summary");
      const sumText = summary ? (summary.textContent || "").trim() : "";
      if (/^(thought|thinking|reasoning)\b/i.test(sumText)) {
        details.remove();
        removedThinking = true;
      }
    }
    return removedThinking;
  }

  const BLOCK_TAGS = new Set([
    "P", "DIV", "LI", "TR", "H1", "H2", "H3", "H4", "H5", "H6",
    "BLOCKQUOTE", "SECTION", "ARTICLE", "HEADER", "FOOTER"
  ]);

  function domNodeToText(node, chunks) {
    if (!node) {
      return;
    }
    if (node.nodeType === 3) {
      chunks.push(node.nodeValue || "");
      return;
    }
    if (node.nodeType !== 1) {
      return;
    }
    const tag = node.tagName ? node.tagName.toUpperCase() : "";
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "SVG" || tag === "NOSCRIPT") {
      return;
    }
    if (tag === "BR") {
      chunks.push("\n");
      return;
    }
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock && chunks.length > 0 && !chunks[chunks.length - 1].endsWith("\n")) {
      chunks.push("\n");
    }
    for (let child = node.firstChild; child; child = child.nextSibling) {
      domNodeToText(child, chunks);
    }
    if (isBlock && chunks.length > 0 && !chunks[chunks.length - 1].endsWith("\n")) {
      chunks.push("\n");
    }
  }

  function extractMessageData(element, siteId) {
    const clone = element.cloneNode(true);
    const cfg = SITE_CONFIGS[siteId] || SITE_CONFIGS.universal;

    const removedThinking = siteId === "arena"
      ? stripArenaThinkingFromClone(clone)
      : stripGeneralThinkingFromClone(clone, cfg.thinkingSelectors);

    // Strip pure UI buttons/action bars before text extraction
    for (const uiNode of Array.from(
      clone.querySelectorAll(
        'button, .sr-only, [data-testid*="copy" i], [aria-label*="Copy" i], .copy-button'
      )
    )) {
      if (uiNode !== clone) {
        uiNode.remove();
      }
    }

    replaceCodeBlocksWithFences(clone);

    // On Arena, if explicit non-thinking .prose blocks remain, prefer joining them cleanly when wrapper chrome exists
    let text = "";
    if (siteId === "arena") {
      const proseNodes = dedupeTopLevelElements(Array.from(clone.querySelectorAll(".prose")));
      if (proseNodes.length > 0) {
        const parts = proseNodes.map((p) => {
          const buf = [];
          domNodeToText(p, buf);
          return buf.join("").replace(/\n{3,}/g, "\n\n").trim();
        }).filter(Boolean);
        text = parts.join("\n\n");
      }
    }

    if (!text) {
      const buf = [];
      domNodeToText(clone, buf);
      text = buf.join("").replace(/\n{3,}/g, "\n\n").trim();
    }

    const thinkingPlaceholderOnly =
      /^(thought\s+for\s+[\d.]+\s*[a-z]*|thinking\.{0,3}|reasoning\.{0,3})$/i.test(text);

    if (thinkingPlaceholderOnly) {
      return { text: "", isThinkingOnly: true };
    }

    return {
      text,
      isThinkingOnly: Boolean(removedThinking && !text)
    };
  }

  function isLikelyArenaAssistantNode(el) {
    if (!el) {
      return false;
    }
    if (el.matches && el.matches('[data-testid="user-message"], [class*="user-message" i]')) {
      return false;
    }
    if (el.querySelector && el.querySelector('[data-testid="user-message"]')) {
      return false;
    }
    if (el.getAttribute && el.getAttribute("data-message-author-role") === "user") {
      return false;
    }
    // User turns in Arena typically sit in self-end bubbles or lack .prose / assistant controls
    const cls = typeof el.className === "string" ? el.className : "";
    if (/\bself-end\b/.test(cls) && !el.querySelector(".prose")) {
      return false;
    }
    if (el.querySelector(".prose, [data-testid*='thought' i], details, pre")) {
      return true;
    }
    if (el.matches && el.matches('[data-testid="assistant-message"]')) {
      return true;
    }
    return false;
  }

  function orderArenaElements(elements) {
    if (elements.length <= 1) {
      return elements;
    }
    const first = elements[0];
    const last = elements[elements.length - 1];
    const listParent = first.closest ? first.closest("ol, ul") : first.parentElement;

    if (listParent && typeof getComputedStyle === "function") {
      const dir = getComputedStyle(listParent).flexDirection;
      if (dir === "column-reverse") {
        return [...elements].reverse();
      }
    }

    if (typeof first.getBoundingClientRect === "function" && typeof last.getBoundingClientRect === "function") {
      const r1 = first.getBoundingClientRect();
      const r2 = last.getBoundingClientRect();
      if ((r1.height > 0 || r2.height > 0) && r1.top > r2.top + 4) {
        return [...elements].reverse();
      }
    }
    return elements;
  }

  function getAssistantMessages() {
    if (typeof document === "undefined") {
      return [];
    }
    const site = detectSite();
    const cfg = SITE_CONFIGS[site.id] || SITE_CONFIGS.universal;
    let rawNodes = queryFirstNonEmpty(document, cfg.assistantSelectors);
    if (rawNodes.length === 0 && site.id !== "universal") {
      rawNodes = queryFirstNonEmpty(document, SITE_CONFIGS.universal.assistantSelectors);
    }

    let nodes = dedupeTopLevelElements(rawNodes);
    if (site.id === "arena") {
      nodes = nodes.filter(isLikelyArenaAssistantNode);
      nodes = orderArenaElements(nodes);
    }

    const messages = [];
    for (const el of nodes) {
      const { text, isThinkingOnly } = extractMessageData(el, site.id);
      if (!text && !isThinkingOnly) {
        continue;
      }
      messages.push({
        id: getStableElementId(el, site.id),
        element: el,
        text,
        isThinkingOnly
      });
    }
    return messages;
  }

  function isStreaming() {
    if (typeof document === "undefined") {
      return false;
    }
    const site = detectSite();
    const cfg = SITE_CONFIGS[site.id] || SITE_CONFIGS.universal;
    const selectors = [...new Set([...cfg.streamingSelectors, ...SITE_CONFIGS.universal.streamingSelectors])];

    for (const sel of selectors) {
      try {
        const matches = queryAllDeep(document, sel);
        for (const el of matches) {
          if (el.getAttribute("aria-busy") === "true" || el.getAttribute("data-is-streaming") === "true") {
            return true;
          }
          if (isElementVisible(el)) {
            return true;
          }
        }
      } catch (_) {
        // Ignore invalid selector.
      }
    }
    return false;
  }

  function isControlDisabled(el) {
    if (!el) return true;
    if (Boolean(el.disabled)) return true;
    if (typeof el.getAttribute === "function" && el.getAttribute("aria-disabled") === "true") {
      return true;
    }
    if (el.classList && el.classList.contains("disabled")) {
      return true;
    }
    if (typeof el.closest === "function" && el.closest(".disabled, [aria-disabled='true'], [disabled]")) {
      return true;
    }
    return false;
  }

  function findComposerContainer(composer) {
    if (!composer) return null;
    let best = composer.parentElement || composer;
    let cur = composer.parentElement;
    for (let depth = 0; depth < 8 && cur && cur !== document.body && cur !== document.documentElement; depth += 1) {
      const tag = (cur.tagName || "").toLowerCase();
      const cls = typeof cur.className === "string" ? cur.className.toLowerCase() : "";
      const testId = typeof cur.getAttribute === "function" ? String(cur.getAttribute("data-testid") || "").toLowerCase() : "";
      if (
        tag === "form" ||
        testId === "chat-editor" ||
        cls.includes("chat-editor") ||
        cls.includes("chat-input") ||
        cls.includes("composer") ||
        cls.includes("input-area")
      ) {
        best = cur;
      }
      cur = cur.parentElement;
    }
    return best;
  }

  function countComposerAttachments(composer) {
    const container = findComposerContainer(composer);
    if (!container || typeof container.querySelectorAll !== "function") {
      return 0;
    }
    let count = 0;
    const seen = new Set();
    const sel = '[class*="file-card" i], [class*="file-item" i], [class*="attachment" i], [class*="file-preview" i], [class*="upload-item" i], [class*="pasted" i], [data-testid*="attachment" i], [data-testid*="file" i]';
    try {
      const items = container.querySelectorAll(sel);
      for (const el of items) {
        if (!el || seen.has(el) || (composer && composer.contains && composer.contains(el))) {
          continue;
        }
        if (isElementVisible(el)) {
          seen.add(el);
          count += 1;
        }
      }
    } catch (_) {
      // Ignore invalid selector in older engines.
    }
    if (count === 0 && typeof container.textContent === "string") {
      const composerText = getComposerText(composer);
      const outsideText = composerText ? container.textContent.replace(composerText, "") : container.textContent;
      if (/\bTXT\b[\s\S]{0,24}\b\d+(?:\.\d+)?\s*(?:B|KB|MB)\b/i.test(outsideText)) {
        count = 1;
      }
    }
    return count;
  }

  function hasComposerUploadInProgress(composer) {
    const container = findComposerContainer(composer);
    if (!container || typeof container.querySelectorAll !== "function") {
      return false;
    }
    const sel = '[class*="uploading" i], [class*="upload-progress" i], [class*="file-loading" i], [aria-label*="uploading" i]';
    try {
      const items = container.querySelectorAll(sel);
      for (const el of items) {
        if (el && isElementVisible(el)) {
          return true;
        }
      }
    } catch (_) {
      // Ignore.
    }
    return false;
  }

  function isInsideNonComposerArea(el) {
    if (!el || typeof el.closest !== "function") {
      return false;
    }
    try {
      return Boolean(
        el.closest(
          'pre, code, .cm-editor, .monaco-editor, .ace_editor, [class*="code-block" i], [class*="codeblock" i], [class*="assistant-message" i], .response-message-content, .qwen-markdown, .markdown-prose'
        )
      );
    } catch (_) {
      return false;
    }
  }

  function findComposer() {
    if (typeof document === "undefined") {
      return null;
    }
    const site = detectSite();
    const cfg = SITE_CONFIGS[site.id] || SITE_CONFIGS.universal;
    const selectors = [...new Set([...cfg.composerSelectors, ...SITE_CONFIGS.universal.composerSelectors])];

    let fallback = null;
    for (const sel of selectors) {
      try {
        const candidates = queryAllDeep(document, sel);
        const visibleValid = [];
        for (const el of candidates) {
          if (isControlDisabled(el) || isInsideNonComposerArea(el)) {
            continue;
          }
          if (isElementVisible(el)) {
            visibleValid.push(el);
          } else if (!fallback) {
            fallback = el;
          }
        }
        if (visibleValid.length === 1) {
          return visibleValid[0];
        }
        if (visibleValid.length > 1) {
          // Prefer the composer closest to the bottom of the viewport (chat input bar, not top search/code boxes)
          visibleValid.sort((a, b) => {
            const ra = typeof a.getBoundingClientRect === "function" ? a.getBoundingClientRect() : { bottom: 0 };
            const rb = typeof b.getBoundingClientRect === "function" ? b.getBoundingClientRect() : { bottom: 0 };
            return (rb.bottom || 0) - (ra.bottom || 0);
          });
          return visibleValid[0];
        }
      } catch (_) {
        // Ignore invalid selector.
      }
    }

    const active = document.activeElement;
    if (active && (active.tagName === "TEXTAREA" || active.isContentEditable) && !isInsideNonComposerArea(active)) {
      return active;
    }
    return fallback;
  }

  function setNativeTextareaValue(textarea, value) {
    const proto = typeof HTMLTextAreaElement !== "undefined" ? HTMLTextAreaElement.prototype : null;
    const desc = proto ? Object.getOwnPropertyDescriptor(proto, "value") : null;
    if (desc && typeof desc.set === "function") {
      desc.set.call(textarea, value);
    } else {
      textarea.value = value;
    }
    textarea.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function dispatchPasteText(target, text) {
    if (typeof DataTransfer === "undefined" || typeof ClipboardEvent === "undefined") {
      return false;
    }
    try {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      target.dispatchEvent(pasteEvent);
      return pasteEvent.defaultPrevented;
    } catch (_) {
      return false;
    }
  }

  function clearContentEditable(el) {
    el.focus();
    if (typeof window !== "undefined" && typeof window.getSelection === "function" && typeof document.createRange === "function") {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    if (typeof document.execCommand === "function") {
      try {
        document.execCommand("selectAll", false, null);
        document.execCommand("delete", false, null);
      } catch (_) {
        // Ignore execCommand failure.
      }
    }

    // Fallback cleanup if ProseMirror / editor did not clear via execCommand
    if ((el.textContent || "").length > 0) {
      try {
        el.dispatchEvent(
          new InputEvent("beforeinput", {
            bubbles: true,
            cancelable: true,
            inputType: "deleteContentBackward"
          })
        );
      } catch (_) {
        // Ignore.
      }
      if ((el.textContent || "").length > 0) {
        el.textContent = "";
      }
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
    }
  }

  function getComposerText(el) {
    if (!el) return "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      return el.value || "";
    }
    return el.textContent || "";
  }

  function dispatchBeforeInputPaste(target, text) {
    if (typeof InputEvent === "undefined") {
      return false;
    }
    try {
      let dt = null;
      if (typeof DataTransfer !== "undefined") {
        dt = new DataTransfer();
        dt.setData("text/plain", text);
      }
      const ev = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertFromPaste",
        data: text,
        ...(dt ? { dataTransfer: dt } : {})
      });
      target.dispatchEvent(ev);
      return ev.defaultPrevented;
    } catch (_) {
      return false;
    }
  }

  async function injectText(text, options = {}) {
    const composer = findComposer();
    if (!composer) {
      return false;
    }

    const str = String(text ?? "");
    const append = Boolean(options && options.append);
    const clearFirst = options && typeof options.clearFirst === "boolean" ? options.clearFirst : !append;

    composer.focus();

    if (composer.tagName === "TEXTAREA" || composer.tagName === "INPUT") {
      const prev = clearFirst ? "" : (composer.value || "");
      const sep = prev && !prev.endsWith("\n") && str ? "\n" : "";
      const nextVal = `${prev}${sep}${str}`;
      setNativeTextareaValue(composer, nextVal);
      return true;
    }

    // ContentEditable / Lexical / ProseMirror / Quill composer
    if (clearFirst) {
      clearContentEditable(composer);
    } else if (append && typeof window !== "undefined" && typeof window.getSelection === "function") {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(composer);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    const site = detectSite();
    const existing = getComposerText(composer);
    const payload = append && existing && !existing.endsWith("\n") && str ? `\n${str}` : str;
    const beforeLen = existing.length;
    const beforeAttachments = countComposerAttachments(composer);
    if (!payload) {
      return true;
    }

    // 1. Prefer DataTransfer ClipboardEvent paste and allow async Lexical/ProseMirror or paste-to-file conversion
    const pasteHandled = dispatchPasteText(composer, payload);
    await sleep(payload.length > 3000 ? 150 : 35);
    let afterLen = getComposerText(composer).length;
    const afterAttachments = countComposerAttachments(composer);

    const convertedToFile = afterLen <= beforeLen && (
      (afterAttachments > beforeAttachments) ||
      (pasteHandled && site.id === "kimi" && payload.length > 3500)
    );
    if (convertedToFile) {
      lastAttachmentAt = Date.now();
      if (getComposerText(composer).trim().length === 0) {
        const triggerText = (options && typeof options.attachmentTriggerText === "string" && options.attachmentTriggerText.trim())
          ? options.attachmentTriggerText.trim()
          : (payload.includes("[CloudCode Tool Output]")
            ? "[CloudCode Tool Output] Read the attached output and continue."
            : "CloudCode MCP connected. Read the attached instructions and confirm ready.");

        if (typeof document.execCommand === "function") {
          try {
            document.execCommand("insertText", false, triggerText);
          } catch (_) {
            // Ignore execCommand failure.
          }
        }
        if (getComposerText(composer).trim().length === 0) {
          dispatchBeforeInputPaste(composer, triggerText);
          await sleep(20);
        }
        if (getComposerText(composer).trim().length === 0) {
          composer.textContent = triggerText;
          if (typeof InputEvent !== "undefined") {
            composer.dispatchEvent(
              new InputEvent("input", {
                bubbles: true,
                inputType: "insertText",
                data: triggerText
              })
            );
          }
        }
      }
      return true;
    }

    // 2. Fallback to beforeinput insertFromPaste if editor ignored ClipboardEvent
    if (!pasteHandled && afterLen <= beforeLen) {
      dispatchBeforeInputPaste(composer, payload);
      await sleep(25);
      afterLen = getComposerText(composer).length;
    }

    // 3. Fallback to document.execCommand("insertText") without artificial 2000-char cap
    if (afterLen <= beforeLen && typeof document.execCommand === "function") {
      try {
        document.execCommand("insertText", false, payload);
      } catch (_) {
        // Ignore execCommand failure.
      }
      await sleep(20);
      afterLen = getComposerText(composer).length;
    }

    // 4. Final fallback: direct textContent assignment + input event
    if (afterLen <= beforeLen) {
      if (append && existing) {
        composer.textContent = `${existing}${payload}`;
      } else {
        composer.textContent = payload;
      }
      if (typeof InputEvent !== "undefined") {
        composer.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertFromPaste",
            data: payload
          })
        );
      }
    }

    return true;
  }

  function base64ToUint8Array(base64) {
    const clean = String(base64 || "").replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
    if (!clean) {
      return new Uint8Array(0);
    }
    const binary = typeof atob === "function"
      ? atob(clean)
      : Buffer.from(clean, "base64").toString("binary");
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function extensionForMime(mimeType) {
    const lower = String(mimeType || "").toLowerCase();
    if (lower.includes("jpeg") || lower.includes("jpg")) return "jpg";
    if (lower.includes("webp")) return "webp";
    if (lower.includes("gif")) return "gif";
    return "png";
  }

  async function attachImages(images) {
    if (!Array.isArray(images) || images.length === 0) {
      return false;
    }
    if (typeof DataTransfer === "undefined" || typeof File === "undefined" || typeof Blob === "undefined") {
      return false;
    }

    const dt = new DataTransfer();
    let added = 0;
    for (let i = 0; i < images.length; i += 1) {
      const img = images[i];
      if (!img || typeof img.data !== "string" || !img.data.trim()) {
        continue;
      }
      const mimeType = img.mimeType || "image/png";
      const bytes = base64ToUint8Array(img.data);
      if (bytes.length === 0) {
        continue;
      }
      const blob = new Blob([bytes], { type: mimeType });
      const file = new File([blob], `cloudcode-capture-${i + 1}.${extensionForMime(mimeType)}`, {
        type: mimeType
      });
      dt.items.add(file);
      added += 1;
    }

    if (added === 0) {
      return false;
    }

    const composer = findComposer();
    const target = composer || (typeof document !== "undefined" ? document.body : null);
    if (!target) {
      return false;
    }

    if (typeof target.focus === "function") {
      target.focus();
    }

    if (typeof ClipboardEvent !== "undefined") {
      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      target.dispatchEvent(pasteEvent);
      lastAttachmentAt = Date.now();
      return true;
    }

    return false;
  }

  function scoreSendCandidate(btn, composerAncestors, composerRect) {
    let score = 0;
    let cur = btn;
    for (let depth = 0; depth < 9 && cur; depth += 1) {
      if (composerAncestors.has(cur)) {
        score += 10000 - depth * 100 - composerAncestors.get(cur) * 50;
        break;
      }
      cur = cur.parentElement;
    }
    if (composerRect && typeof btn.getBoundingClientRect === "function") {
      const br = btn.getBoundingClientRect();
      const cx = (br.left + br.right) / 2;
      const cy = (br.top + br.bottom) / 2;
      const dist = Math.hypot(cx - composerRect.right, cy - composerRect.bottom);
      score -= dist;
    }
    return score;
  }

  function triggerRealisticClick(el) {
    if (!el) return;
    try {
      if (typeof PointerEvent !== "undefined") {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, view: typeof window !== "undefined" ? window : undefined }));
      }
      if (typeof MouseEvent !== "undefined") {
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: typeof window !== "undefined" ? window : undefined }));
      }
      if (typeof PointerEvent !== "undefined") {
        el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, view: typeof window !== "undefined" ? window : undefined }));
      }
      if (typeof MouseEvent !== "undefined") {
        el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: typeof window !== "undefined" ? window : undefined }));
      }
    } catch (_) {
      // Fallback straight to element click in constrained environments.
    }
    if (typeof el.click === "function") {
      el.click();
    }
  }

  function didMessageSend(composer, beforeText, beforeAttachCount) {
    if (isStreaming()) {
      return true;
    }
    if (composer && composer.isConnected === false) {
      return true;
    }
    const curText = getComposerText(composer).trim();
    if (beforeText.length > 0 && curText.length === 0) {
      return true;
    }
    if (beforeAttachCount > 0 && countComposerAttachments(composer) < beforeAttachCount) {
      return true;
    }
    return false;
  }

  async function clickSend() {
    if (typeof document === "undefined") {
      return false;
    }
    const site = detectSite();
    const cfg = SITE_CONFIGS[site.id] || SITE_CONFIGS.universal;
    const selectors = [...new Set([...cfg.sendSelectors, ...SITE_CONFIGS.universal.sendSelectors])];

    const composer = findComposer();
    const beforeText = getComposerText(composer).trim();
    const beforeAttachCount = countComposerAttachments(composer);
    const hasAttachment = beforeAttachCount > 0 || (Date.now() - lastAttachmentAt) < 8000;
    const composerAncestors = new Map();
    let cur = composer;
    for (let depth = 0; depth < 10 && cur; depth += 1) {
      composerAncestors.set(cur, depth);
      cur = cur.parentElement;
    }
    const composerRect = composer && typeof composer.getBoundingClientRect === "function"
      ? composer.getBoundingClientRect()
      : null;

    const maxAttempts = hasAttachment ? 26 : 10;
    const pollMs = hasAttachment ? 180 : 90;
    let clickCount = 0;

    // Poll until attachments upload & Lexical/React/Angular composers enable Send
    const allowHiddenRectFallback = Boolean(document && document.hidden);
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      await sleep(attempt === 0 ? (hasAttachment ? 220 : 75) : pollMs);
      if (hasAttachment && attempt < 18 && hasComposerUploadInProgress(composer)) {
        continue;
      }
      const validButtons = [];
      const hiddenFallbackButtons = [];
      const seen = new Set();
      for (const sel of selectors) {
        try {
          const candidates = queryAllDeep(document, sel);
          for (const btn of candidates) {
            if (!btn || seen.has(btn) || isControlDisabled(btn)) {
              continue;
            }
            if (isElementVisible(btn)) {
              seen.add(btn);
              validButtons.push(btn);
            } else if (allowHiddenRectFallback && isElementStyledVisible(btn)) {
              seen.add(btn);
              hiddenFallbackButtons.push(btn);
            }
          }
        } catch (_) {
          // Ignore invalid selector.
        }
      }
      const chosenPool = validButtons.length > 0 ? validButtons : hiddenFallbackButtons;
      if (chosenPool.length > 0 && clickCount < 2) {
        chosenPool.sort((a, b) =>
          scoreSendCandidate(b, composerAncestors, composerRect) -
          scoreSendCandidate(a, composerAncestors, composerRect)
        );
        triggerRealisticClick(chosenPool[0]);
        clickCount += 1;

        if (beforeText.length === 0 && beforeAttachCount === 0) {
          return true;
        }
        await sleep(260);
        if (didMessageSend(composer, beforeText, beforeAttachCount)) {
          return true;
        }
        const curLen = getComposerText(composer).trim().length;
        if (beforeText.length > 0 && curLen < Math.max(1, beforeText.length * 0.5)) {
          return true;
        }
        if (clickCount >= 2) {
          break;
        }
      }
    }

    const fallbackComposer = findComposer() || composer;
    if (fallbackComposer && typeof KeyboardEvent !== "undefined") {
      const keyOpts = {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        which: 13,
        ctrlKey: site.id === "aistudio",
        bubbles: true,
        cancelable: true,
        composed: true
      };
      fallbackComposer.dispatchEvent(new KeyboardEvent("keydown", keyOpts));
      fallbackComposer.dispatchEvent(new KeyboardEvent("keypress", keyOpts));
      fallbackComposer.dispatchEvent(new KeyboardEvent("keyup", keyOpts));
      await sleep(200);
    }

    if (beforeText.length === 0 && beforeAttachCount === 0) {
      return clickCount > 0;
    }
    return didMessageSend(fallbackComposer || composer, beforeText, beforeAttachCount);
  }

  function getUserMessageElements() {
    if (typeof document === "undefined") {
      return [];
    }
    const site = detectSite();
    const cfg = SITE_CONFIGS[site.id] || SITE_CONFIGS.universal;
    let nodes = queryFirstNonEmpty(document, cfg.userSelectors);
    if (nodes.length === 0 && site.id !== "universal") {
      nodes = queryFirstNonEmpty(document, SITE_CONFIGS.universal.userSelectors);
    }
    nodes = dedupeTopLevelElements(nodes);
    if (site.id === "arena") {
      nodes = orderArenaElements(nodes);
    }
    return nodes;
  }

  function getUserTurnInfo() {
    const nodes = getUserMessageElements();
    if (nodes.length === 0) {
      return { count: 0, text: "" };
    }
    const last = nodes[nodes.length - 1];
    const buf = [];
    domNodeToText(last, buf);
    return {
      count: nodes.length,
      text: buf.join("").replace(/\n{3,}/g, "\n\n").trim()
    };
  }

  function getLastUserMessage() {
    return getUserTurnInfo().text;
  }

  function getComposerAnchorRect() {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return null;
    }
    const composer = findComposer();
    if (!composer || !isElementVisible(composer)) {
      return null;
    }

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    let best = composer;
    let cur = composer.parentElement;

    for (let depth = 0; depth < 9 && cur && cur !== document.body && cur !== document.documentElement; depth += 1) {
      const r = cur.getBoundingClientRect();
      if (r.width >= 220 && r.width <= Math.min(1200, vw - 16) && r.height >= 32 && r.height <= 360 && r.bottom <= vh + 24 && r.top >= 40) {
        const tag = (cur.tagName || "").toLowerCase();
        const cls = typeof cur.className === "string" ? cur.className.toLowerCase() : "";
        const testId = typeof cur.getAttribute === "function" ? String(cur.getAttribute("data-testid") || "").toLowerCase() : "";
        if (
          tag === "form" ||
          tag.includes("input-area") ||
          testId === "chat-editor" ||
          cls.includes("chat-editor") ||
          cls.includes("chat-input") ||
          cls.includes("input-area") ||
          cls.includes("composer") ||
          cls.includes("prompt") ||
          cls.includes("text-input") ||
          cls.includes("editor-wrap") ||
          r.height <= 160
        ) {
          best = cur;
        }
      }
      cur = cur.parentElement;
    }

    const rect = best.getBoundingClientRect();
    if (!rect || rect.width < 40 || rect.height < 12) {
      return null;
    }
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height
    };
  }

  return {
    detectSite,
    getAssistantMessages,
    getUserMessageElements,
    isStreaming,
    injectText,
    attachImages,
    clickSend,
    getLastUserMessage,
    getUserTurnInfo,
    getComposerAnchorRect,
    isControlDisabled,
    findComposer,
    getComposerText,
    extractPreCodeText,
    detectCodeBlockLanguage,
    setSleepImpl
  };
});
