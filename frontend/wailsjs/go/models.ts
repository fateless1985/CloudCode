export namespace cloudconnect {
	
	export class DeviceInfo {
	    id: string;
	    name: string;
	    ip: string;
	    userAgent?: string;
	    pairedAt: number;
	    lastSeenAt: number;
	    connected: boolean;
	
	    static createFrom(source: any = {}) {
	        return new DeviceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.ip = source["ip"];
	        this.userAgent = source["userAgent"];
	        this.pairedAt = source["pairedAt"];
	        this.lastSeenAt = source["lastSeenAt"];
	        this.connected = source["connected"];
	    }
	}
	export class PairingInfo {
	    token: string;
	    pin: string;
	    url: string;
	    qrCodePng: string;
	    expiresAt: number;
	    usbUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new PairingInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.token = source["token"];
	        this.pin = source["pin"];
	        this.url = source["url"];
	        this.qrCodePng = source["qrCodePng"];
	        this.expiresAt = source["expiresAt"];
	        this.usbUrl = source["usbUrl"];
	    }
	}
	export class Status {
	    running: boolean;
	    host: string;
	    port: number;
	    url: string;
	    clients: number;
	    devices: DeviceInfo[];
	    version: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.host = source["host"];
	        this.port = source["port"];
	        this.url = source["url"];
	        this.clients = source["clients"];
	        this.devices = this.convertValues(source["devices"], DeviceInfo);
	        this.version = source["version"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class USBStatus {
	    adbPath: string;
	    adbFound: boolean;
	    devices: string[];
	    tunnelActive: boolean;
	    tunnelPort: number;
	    lanIPs: string[];
	    tetherIPs: string[];
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new USBStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.adbPath = source["adbPath"];
	        this.adbFound = source["adbFound"];
	        this.devices = source["devices"];
	        this.tunnelActive = source["tunnelActive"];
	        this.tunnelPort = source["tunnelPort"];
	        this.lanIPs = source["lanIPs"];
	        this.tetherIPs = source["tetherIPs"];
	        this.message = source["message"];
	    }
	}

}

export namespace cloudvault {
	
	export class Entry {
	    path: string;
	    name: string;
	    ext: string;
	    size: number;
	    kind: string;
	    sourceLabel: string;
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.ext = source["ext"];
	        this.size = source["size"];
	        this.kind = source["kind"];
	        this.sourceLabel = source["sourceLabel"];
	    }
	}
	export class SourceInfo {
	    url?: string;
	    apiHost?: string;
	    code?: string;
	    label: string;
	    kind: string;
	    fileCount: number;
	    totalSize: number;
	    managed?: boolean;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new SourceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.apiHost = source["apiHost"];
	        this.code = source["code"];
	        this.label = source["label"];
	        this.kind = source["kind"];
	        this.fileCount = source["fileCount"];
	        this.totalSize = source["totalSize"];
	        this.managed = source["managed"];
	        this.error = source["error"];
	    }
	}
	export class Status {
	    configuredUrls: number;
	    indexed: boolean;
	    indexing: boolean;
	    totalFiles: number;
	    updatedAt?: string;
	    cachePath: string;
	    extractDir: string;
	    sources: SourceInfo[];
	    lastError?: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.configuredUrls = source["configuredUrls"];
	        this.indexed = source["indexed"];
	        this.indexing = source["indexing"];
	        this.totalFiles = source["totalFiles"];
	        this.updatedAt = source["updatedAt"];
	        this.cachePath = source["cachePath"];
	        this.extractDir = source["extractDir"];
	        this.sources = this.convertValues(source["sources"], SourceInfo);
	        this.lastError = source["lastError"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace config {
	
	export class APIProviderConfig {
	    id: string;
	    enabled: boolean;
	    apiKey: string;
	    baseURL: string;
	    model: string;
	
	    static createFrom(source: any = {}) {
	        return new APIProviderConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.enabled = source["enabled"];
	        this.apiKey = source["apiKey"];
	        this.baseURL = source["baseURL"];
	        this.model = source["model"];
	    }
	}
	export class MCPServerConfig {
	    name: string;
	    command: string;
	    args: string[];
	    enabled: boolean;
	    description: string;
	
	    static createFrom(source: any = {}) {
	        return new MCPServerConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.command = source["command"];
	        this.args = source["args"];
	        this.enabled = source["enabled"];
	        this.description = source["description"];
	    }
	}
	export class AppConfig {
	    host: string;
	    port: number;
	    autoStartBridge: boolean;
	    language: string;
	    theme: string;
	    accentColor: string;
	    accentColors?: string[];
	    glassMode: string;
	    wallpaper?: string;
	    glassTint?: string;
	    fontFamily?: string;
	    uiScale?: number;
	    xmasSnow?: boolean;
	    potatoMode?: boolean;
	    potatoPromptDismissed?: boolean;
	    cloudConnectEnabled: boolean;
	    cloudConnectPort: number;
	    robloxStudioPath: string;
	    blenderPath?: string;
	    skillsDir: string;
	    cloudVaultUrls?: string[];
	    apiProviders: APIProviderConfig[];
	    mcpServers: MCPServerConfig[];
	
	    static createFrom(source: any = {}) {
	        return new AppConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.host = source["host"];
	        this.port = source["port"];
	        this.autoStartBridge = source["autoStartBridge"];
	        this.language = source["language"];
	        this.theme = source["theme"];
	        this.accentColor = source["accentColor"];
	        this.accentColors = source["accentColors"];
	        this.glassMode = source["glassMode"];
	        this.wallpaper = source["wallpaper"];
	        this.glassTint = source["glassTint"];
	        this.fontFamily = source["fontFamily"];
	        this.uiScale = source["uiScale"];
	        this.xmasSnow = source["xmasSnow"];
	        this.potatoMode = source["potatoMode"];
	        this.potatoPromptDismissed = source["potatoPromptDismissed"];
	        this.cloudConnectEnabled = source["cloudConnectEnabled"];
	        this.cloudConnectPort = source["cloudConnectPort"];
	        this.robloxStudioPath = source["robloxStudioPath"];
	        this.blenderPath = source["blenderPath"];
	        this.skillsDir = source["skillsDir"];
	        this.cloudVaultUrls = source["cloudVaultUrls"];
	        this.apiProviders = this.convertValues(source["apiProviders"], APIProviderConfig);
	        this.mcpServers = this.convertValues(source["mcpServers"], MCPServerConfig);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class RobloxDetection {
	    found: boolean;
	    exePath: string;
	    versionDir: string;
	    mcpSupported: boolean;
	    mcpExePath?: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new RobloxDetection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.found = source["found"];
	        this.exePath = source["exePath"];
	        this.versionDir = source["versionDir"];
	        this.mcpSupported = source["mcpSupported"];
	        this.mcpExePath = source["mcpExePath"];
	        this.message = source["message"];
	    }
	}

}

export namespace localvault {
	
	export class CheckpointMeta {
	    id: string;
	    name: string;
	    note: string;
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new CheckpointMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.note = source["note"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class ItemMeta {
	    id: string;
	    title: string;
	    kind: string;
	    tags: string[];
	    summary: string;
	    sizeBytes: number;
	    createdAt: string;
	    updatedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new ItemMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.kind = source["kind"];
	        this.tags = source["tags"];
	        this.summary = source["summary"];
	        this.sizeBytes = source["sizeBytes"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	    }
	}

}

export namespace logs {
	
	export class LogEntry {
	    ts: string;
	    level: string;
	    source: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new LogEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ts = source["ts"];
	        this.level = source["level"];
	        this.source = source["source"];
	        this.message = source["message"];
	    }
	}

}

export namespace main {
	
	export class APIProviderTestResult {
	    ok: boolean;
	    message: string;
	    latencyMs: number;
	    models: string[];
	
	    static createFrom(source: any = {}) {
	        return new APIProviderTestResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.message = source["message"];
	        this.latencyMs = source["latencyMs"];
	        this.models = source["models"];
	    }
	}
	export class ActionResult {
	    ok: boolean;
	    message: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new ActionResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.message = source["message"];
	        this.error = source["error"];
	    }
	}
	export class BridgeStatusPayload {
	    running: boolean;
	    host: string;
	    port: number;
	    wsUrl: string;
	    clients: number;
	    studioFound: boolean;
	    studioPath: string;
	    mcpCount: number;
	    toolCount: number;
	    version: string;
	    uptimeSec: number;
	
	    static createFrom(source: any = {}) {
	        return new BridgeStatusPayload(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.host = source["host"];
	        this.port = source["port"];
	        this.wsUrl = source["wsUrl"];
	        this.clients = source["clients"];
	        this.studioFound = source["studioFound"];
	        this.studioPath = source["studioPath"];
	        this.mcpCount = source["mcpCount"];
	        this.toolCount = source["toolCount"];
	        this.version = source["version"];
	        this.uptimeSec = source["uptimeSec"];
	    }
	}
	export class ChatMessage {
	    role: string;
	    content: string;
	
	    static createFrom(source: any = {}) {
	        return new ChatMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.role = source["role"];
	        this.content = source["content"];
	    }
	}
	export class ChatResult {
	    ok: boolean;
	    content: string;
	    finishReason: string;
	    error: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new ChatResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.content = source["content"];
	        this.finishReason = source["finishReason"];
	        this.error = source["error"];
	        this.message = source["message"];
	    }
	}
	export class ChatStoreResult {
	    ok: boolean;
	    json: string;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new ChatStoreResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.json = source["json"];
	        this.error = source["error"];
	    }
	}
	export class ResourcePaths {
	    rootDir: string;
	    skillsDir: string;
	    extensionDir: string;
	    dataDir: string;
	    frontendDir: string;
	    helperBinDir: string;
	    configPath: string;
	    executable: string;
	
	    static createFrom(source: any = {}) {
	        return new ResourcePaths(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rootDir = source["rootDir"];
	        this.skillsDir = source["skillsDir"];
	        this.extensionDir = source["extensionDir"];
	        this.dataDir = source["dataDir"];
	        this.frontendDir = source["frontendDir"];
	        this.helperBinDir = source["helperBinDir"];
	        this.configPath = source["configPath"];
	        this.executable = source["executable"];
	    }
	}
	export class SystemHardwareInfo {
	    totalRamMB: number;
	    availRamMB: number;
	    cpuCores: number;
	    lowSpec: boolean;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new SystemHardwareInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.totalRamMB = source["totalRamMB"];
	        this.availRamMB = source["availRamMB"];
	        this.cpuCores = source["cpuCores"];
	        this.lowSpec = source["lowSpec"];
	        this.reason = source["reason"];
	    }
	}

}

export namespace mcp {
	
	export class CallToolResult {
	    ok: boolean;
	    server: string;
	    tool: string;
	    durationMs: number;
	    output: any;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CallToolResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.server = source["server"];
	        this.tool = source["tool"];
	        this.durationMs = source["durationMs"];
	        this.output = source["output"];
	        this.error = source["error"];
	    }
	}
	export class ServerStatus {
	    name: string;
	    enabled: boolean;
	    running: boolean;
	    toolCount: number;
	    lastError: string;
	    command: string;
	
	    static createFrom(source: any = {}) {
	        return new ServerStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.enabled = source["enabled"];
	        this.running = source["running"];
	        this.toolCount = source["toolCount"];
	        this.lastError = source["lastError"];
	        this.command = source["command"];
	    }
	}
	export class ToolInfo {
	    server: string;
	    name: string;
	    description: string;
	    inputSchema: Record<string, any>;
	
	    static createFrom(source: any = {}) {
	        return new ToolInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.server = source["server"];
	        this.name = source["name"];
	        this.description = source["description"];
	        this.inputSchema = source["inputSchema"];
	    }
	}

}

export namespace skills {
	
	export class SkillItem {
	    name: string;
	    filename: string;
	    path: string;
	    sizeBytes: number;
	    preview: string;
	    content: string;
	
	    static createFrom(source: any = {}) {
	        return new SkillItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.filename = source["filename"];
	        this.path = source["path"];
	        this.sizeBytes = source["sizeBytes"];
	        this.preview = source["preview"];
	        this.content = source["content"];
	    }
	}

}

