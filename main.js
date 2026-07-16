const obsidian = require("obsidian");
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  ConflictResolver: () => ConflictResolver,
  default: () => SyncthingConflictMergePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// src/conflict-parser.ts
var CONFLICT_RE = /^(.+)\.sync-conflict-(\d{8}-\d{6})-([A-Z0-9]{7})(\.[^.]+)$/;
function parseConflictPath(path) {
  var _a;
  const name = (_a = path.split("/").pop()) != null ? _a : path;
  const match = name.match(CONFLICT_RE);
  if (!match) return null;
  const [, baseName, timestamp, deviceId, extension] = match;
  const dir = path.slice(0, path.length - name.length);
  return {
    conflictPath: path,
    basePath: `${dir}${baseName}${extension}`,
    timestamp,
    deviceId,
    extension
  };
}
function isObsidianSettingsJson(basePath) {
  return basePath.startsWith(".obsidian/") && basePath.endsWith(".json") && !basePath.includes("/node_modules/");
}
function isDeviceLocalSettings(basePath) {
  const file = basePath.slice(".obsidian/".length);
  return file === "workspace.json" || file === "workspace-mobile.json" || file === "workspaces.json" || file.startsWith("workspace-") || file === "graph.json";
}

// src/json-merge.ts
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function mergeJsonValues(a, b) {
  if (a === void 0) return b;
  if (b === void 0) return a;
  const sa = JSON.stringify(a);
  const sb = JSON.stringify(b);
  if (sa === sb) return a;
  if (Array.isArray(a) && Array.isArray(b)) {
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const item of [...a, ...b]) {
      const key = JSON.stringify(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    return out;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = /* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)]);
    const out = {};
    for (const key of keys) {
      out[key] = mergeJsonValues(a[key], b[key]);
    }
    return out;
  }
  const lenA = sa.length;
  const lenB = sb.length;
  if (lenA !== lenB) return lenA > lenB ? a : b;
  return a;
}
function mergeJsonDocuments(base, conflict) {
  if (isPlainObject(base) && isPlainObject(conflict)) {
    const keys = /* @__PURE__ */ new Set([...Object.keys(base), ...Object.keys(conflict)]);
    const out = {};
    for (const key of keys) {
      out[key] = mergeJsonValues(base[key], conflict[key]);
    }
    return out;
  }
  return mergeJsonValues(base, conflict);
}
function parseJson(text) {
  return JSON.parse(text);
}
function formatJson(value) {
  return `${JSON.stringify(value, null, 2)}
`;
}

// src/settings.ts
var DEFAULT_SETTINGS = {
  autoMergeObsidianJson: true,
  scanOnStartup: true,
  scanIntervalMinutes: 5,
  notifyOnMerge: true,
  trashConflictFiles: true
};

// src/main.ts
var ConflictResolver = class {
  constructor(app, settings) {
    this.app = app;
    this.settings = settings;
  }
  /**
   * Obsidian's vault.getFiles() does NOT include `.obsidian/` — scan the
   * config folder via the adapter, plus vault files for note conflicts.
   */
  async listConflictPaths() {
    const found = /* @__PURE__ */ new Set();
    for (const file of this.app.vault.getFiles()) {
      if (file.name.includes(".sync-conflict-")) {
        found.add(file.path);
      }
    }
    await this.walkAdapterForConflicts(".obsidian", found);
    return [...found].sort();
  }
  async walkAdapterForConflicts(dir, out) {
    var _a, _b;
    const adapter = this.app.vault.adapter;
    if (!await adapter.exists(dir)) return;
    let listing;
    try {
      listing = await adapter.list(dir);
    } catch (e) {
      return;
    }
    for (const file of listing.files) {
      const name = (_a = file.split("/").pop()) != null ? _a : file;
      if (name.includes(".sync-conflict-")) {
        out.add(file);
      }
    }
    for (const folder of listing.folders) {
      const name = (_b = folder.split("/").pop()) != null ? _b : folder;
      if (name === "node_modules" || name === ".git") continue;
      await this.walkAdapterForConflicts(folder, out);
    }
  }
  async resolveAll() {
    const results = [];
    for (const path of await this.listConflictPaths()) {
      results.push(await this.resolveConflict(path));
    }
    return results;
  }
  async resolveConflict(conflictPath) {
    const parsed = parseConflictPath(conflictPath);
    if (!parsed) {
      return {
        conflictPath,
        basePath: conflictPath,
        merged: false,
        reason: "not a syncthing conflict filename"
      };
    }
    if (!this.settings.autoMergeObsidianJson) {
      return {
        conflictPath,
        basePath: parsed.basePath,
        merged: false,
        reason: "auto-merge disabled"
      };
    }
    if (!isObsidianSettingsJson(parsed.basePath)) {
      return {
        conflictPath,
        basePath: parsed.basePath,
        merged: false,
        reason: "not an Obsidian settings JSON file"
      };
    }
    if (isDeviceLocalSettings(parsed.basePath)) {
      return {
        conflictPath,
        basePath: parsed.basePath,
        merged: false,
        reason: "device-local settings (use .stignore)"
      };
    }
    try {
      const adapter = this.app.vault.adapter;
      const conflictText = await adapter.read(parsed.conflictPath);
      const conflictJson = parseJson(conflictText);
      let baseJson = {};
      if (await adapter.exists(parsed.basePath)) {
        const baseText = await adapter.read(parsed.basePath);
        baseJson = parseJson(baseText);
      }
      const merged = mergeJsonDocuments(baseJson, conflictJson);
      await adapter.write(parsed.basePath, formatJson(merged));
      await this.removeConflictFile(parsed.conflictPath);
      return {
        conflictPath,
        basePath: parsed.basePath,
        merged: true
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        conflictPath,
        basePath: parsed.basePath,
        merged: false,
        reason: message
      };
    }
  }
  async removeConflictFile(path) {
    const adapter = this.app.vault.adapter;
    const abstract = this.app.vault.getAbstractFileByPath(path);
    if (abstract instanceof import_obsidian.TFile && this.settings.trashConflictFiles) {
      await this.app.fileManager.trashFile(abstract);
      return;
    }
    if (await adapter.exists(path)) {
      await adapter.remove(path);
    }
  }
};
var SyncthingConflictMergePlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = DEFAULT_SETTINGS;
    this.scanTimer = null;
  }
  async onload() {
    await this.loadSettings();
    this.resolver = new ConflictResolver(this.app, this.settings);
    this.addSettingTab(new SyncthingMergeSettingTab(this.app, this));
    this.addCommand({
      id: "scan-sync-conflicts",
      name: "Scan and merge Syncthing conflicts",
      callback: () => void this.runScan(true)
    });
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        if (file instanceof import_obsidian.TFile && file.name.includes(".sync-conflict-")) {
          void this.runScan(false);
        }
      })
    );
    if (this.settings.scanOnStartup) {
      this.app.workspace.onLayoutReady(() => {
        window.setTimeout(() => void this.runScan(false), 3e3);
      });
    }
    this.resetScanTimer();
  }
  onunload() {
    if (this.scanTimer !== null) {
      window.clearInterval(this.scanTimer);
    }
  }
  async loadSettings() {
    this.settings = Object.assign(
      {},
      DEFAULT_SETTINGS,
      await this.loadData()
    );
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.resolver = new ConflictResolver(this.app, this.settings);
    this.resetScanTimer();
  }
  resetScanTimer() {
    if (this.scanTimer !== null) {
      window.clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    const minutes = this.settings.scanIntervalMinutes;
    if (minutes > 0) {
      this.scanTimer = window.setInterval(
        () => void this.runScan(false),
        minutes * 6e4
      );
    }
  }
  async runScan(manual) {
    const results = await this.resolver.resolveAll();
    const merged = results.filter((r) => r.merged);
    const skipped = results.filter((r) => !r.merged);
    if (merged.length === 0) {
      if (manual) {
        new import_obsidian.Notice(
          skipped.length > 0 ? `Syncthing Merge: 0 merged, ${skipped.length} skipped` : "Syncthing Merge: no conflicts found"
        );
      }
      return;
    }
    const names = [...new Set(
      merged.map((r) => r.basePath.split("/").pop()).filter(Boolean)
    )].join(", ");
    if (this.settings.notifyOnMerge || manual) {
      new import_obsidian.Notice(`Syncthing Merge: merged ${merged.length} file(s): ${names}`);
    }
    console.info("[syncthing-conflict-merge]", { merged, skipped });
  }
};
var SyncthingMergeSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Syncthing Conflict Merge" });
    new import_obsidian.Setting(containerEl).setName("Auto-merge Obsidian JSON").setDesc(
      "Merge .sync-conflict files under .obsidian/*.json (app.json, plugin data, etc.)."
    ).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.autoMergeObsidianJson).onChange(async (value) => {
        this.plugin.settings.autoMergeObsidianJson = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Scan on startup").setDesc("Run a conflict scan a few seconds after Obsidian opens.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.scanOnStartup).onChange(async (value) => {
        this.plugin.settings.scanOnStartup = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Periodic scan (minutes)").setDesc("0 = disabled. Background scan while Obsidian is open.").addText(
      (text) => text.setPlaceholder("5").setValue(String(this.plugin.settings.scanIntervalMinutes)).onChange(async (value) => {
        const parsed = Number.parseInt(value, 10);
        this.plugin.settings.scanIntervalMinutes = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Notify on merge").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.notifyOnMerge).onChange(async (value) => {
        this.plugin.settings.notifyOnMerge = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Move conflict files to trash").setDesc(
      "After a successful merge, trash vault files; config-folder conflicts are deleted."
    ).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.trashConflictFiles).onChange(async (value) => {
        this.plugin.settings.trashConflictFiles = value;
        await this.plugin.saveSettings();
      })
    );
  }
};
