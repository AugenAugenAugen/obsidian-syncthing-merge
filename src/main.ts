import { App, Notice, Plugin, PluginSettingTab, Setting, TFile } from "obsidian";
import {
	isDeviceLocalSettings,
	isObsidianSettingsJson,
	parseConflictPath,
} from "./conflict-parser";
import {
	formatJson,
	mergeJsonDocuments,
	parseJson,
} from "./json-merge";
import {
	DEFAULT_SETTINGS,
	SyncthingMergeSettings,
} from "./settings";

export interface MergeResult {
	conflictPath: string;
	basePath: string;
	merged: boolean;
	reason?: string;
}

export class ConflictResolver {
	constructor(
		private readonly app: App,
		private readonly settings: SyncthingMergeSettings,
	) {}

	/**
	 * Obsidian's vault.getFiles() does NOT include `.obsidian/` — scan the
	 * config folder via the adapter, plus vault files for note conflicts.
	 */
	async listConflictPaths(): Promise<string[]> {
		const found = new Set<string>();

		for (const file of this.app.vault.getFiles()) {
			if (file.name.includes(".sync-conflict-")) {
				found.add(file.path);
			}
		}

		await this.walkAdapterForConflicts(".obsidian", found);
		return [...found].sort();
	}

	private async walkAdapterForConflicts(
		dir: string,
		out: Set<string>,
	): Promise<void> {
		const adapter = this.app.vault.adapter;
		if (!(await adapter.exists(dir))) return;

		let listing: { files: string[]; folders: string[] };
		try {
			listing = await adapter.list(dir);
		} catch {
			return;
		}

		for (const file of listing.files) {
			const name = file.split("/").pop() ?? file;
			if (name.includes(".sync-conflict-")) {
				out.add(file);
			}
		}

		for (const folder of listing.folders) {
			const name = folder.split("/").pop() ?? folder;
			// Skip huge trees; conflicts there are irrelevant for settings merge
			if (name === "node_modules" || name === ".git") continue;
			await this.walkAdapterForConflicts(folder, out);
		}
	}

	async resolveAll(): Promise<MergeResult[]> {
		const results: MergeResult[] = [];
		for (const path of await this.listConflictPaths()) {
			results.push(await this.resolveConflict(path));
		}
		return results;
	}

	async resolveConflict(conflictPath: string): Promise<MergeResult> {
		const parsed = parseConflictPath(conflictPath);
		if (!parsed) {
			return {
				conflictPath,
				basePath: conflictPath,
				merged: false,
				reason: "not a syncthing conflict filename",
			};
		}

		if (!this.settings.autoMergeObsidianJson) {
			return {
				conflictPath,
				basePath: parsed.basePath,
				merged: false,
				reason: "auto-merge disabled",
			};
		}

		if (!isObsidianSettingsJson(parsed.basePath)) {
			return {
				conflictPath,
				basePath: parsed.basePath,
				merged: false,
				reason: "not an Obsidian settings JSON file",
			};
		}

		if (isDeviceLocalSettings(parsed.basePath)) {
			return {
				conflictPath,
				basePath: parsed.basePath,
				merged: false,
				reason: "device-local settings (use .stignore)",
			};
		}

		try {
			const adapter = this.app.vault.adapter;
			const conflictText = await adapter.read(parsed.conflictPath);
			const conflictJson = parseJson(conflictText);

			let baseJson: unknown = {};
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
				merged: true,
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return {
				conflictPath,
				basePath: parsed.basePath,
				merged: false,
				reason: message,
			};
		}
	}

	private async removeConflictFile(path: string): Promise<void> {
		const adapter = this.app.vault.adapter;
		const abstract = this.app.vault.getAbstractFileByPath(path);
		if (abstract instanceof TFile && this.settings.trashConflictFiles) {
			await this.app.fileManager.trashFile(abstract);
			return;
		}
		// Config-folder conflicts are not vault TFiles — remove on disk
		if (await adapter.exists(path)) {
			await adapter.remove(path);
		}
	}
}

export default class SyncthingConflictMergePlugin extends Plugin {
	settings: SyncthingMergeSettings = DEFAULT_SETTINGS;
	private resolver!: ConflictResolver;
	private scanTimer: number | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.resolver = new ConflictResolver(this.app, this.settings);

		this.addSettingTab(new SyncthingMergeSettingTab(this.app, this));

		this.addCommand({
			id: "scan-sync-conflicts",
			name: "Scan and merge Syncthing conflicts",
			callback: () => void this.runScan(true),
		});

		this.registerEvent(
			this.app.vault.on("create", (file) => {
				if (file instanceof TFile && file.name.includes(".sync-conflict-")) {
					void this.runScan(false);
				}
			}),
		);

		if (this.settings.scanOnStartup) {
			this.app.workspace.onLayoutReady(() => {
				window.setTimeout(() => void this.runScan(false), 3000);
			});
		}

		this.resetScanTimer();
	}

	onunload(): void {
		if (this.scanTimer !== null) {
			window.clearInterval(this.scanTimer);
		}
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.loadData(),
		);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.resolver = new ConflictResolver(this.app, this.settings);
		this.resetScanTimer();
	}

	private resetScanTimer(): void {
		if (this.scanTimer !== null) {
			window.clearInterval(this.scanTimer);
			this.scanTimer = null;
		}
		const minutes = this.settings.scanIntervalMinutes;
		if (minutes > 0) {
			this.scanTimer = window.setInterval(
				() => void this.runScan(false),
				minutes * 60_000,
			);
		}
	}

	private async runScan(manual: boolean): Promise<void> {
		const results = await this.resolver.resolveAll();
		const merged = results.filter((r) => r.merged);
		const skipped = results.filter((r) => !r.merged);

		if (merged.length === 0) {
			if (manual) {
				new Notice(
					skipped.length > 0
						? `Syncthing Merge: 0 merged, ${skipped.length} skipped`
						: "Syncthing Merge: no conflicts found",
				);
			}
			return;
		}

		const names = [...new Set(
			merged
				.map((r) => r.basePath.split("/").pop())
				.filter(Boolean),
		)].join(", ");

		if (this.settings.notifyOnMerge || manual) {
			new Notice(`Syncthing Merge: merged ${merged.length} file(s): ${names}`);
		}

		console.info("[syncthing-conflict-merge]", { merged, skipped });
	}
}

class SyncthingMergeSettingTab extends PluginSettingTab {
	plugin: SyncthingConflictMergePlugin;

	constructor(app: App, plugin: SyncthingConflictMergePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl("h2", { text: "Syncthing Conflict Merge" });

		new Setting(containerEl)
			.setName("Auto-merge Obsidian JSON")
			.setDesc(
				"Merge .sync-conflict files under .obsidian/*.json (app.json, plugin data, etc.).",
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoMergeObsidianJson)
					.onChange(async (value) => {
						this.plugin.settings.autoMergeObsidianJson = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Scan on startup")
			.setDesc("Run a conflict scan a few seconds after Obsidian opens.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.scanOnStartup)
					.onChange(async (value) => {
						this.plugin.settings.scanOnStartup = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Periodic scan (minutes)")
			.setDesc("0 = disabled. Background scan while Obsidian is open.")
			.addText((text) =>
				text
					.setPlaceholder("5")
					.setValue(String(this.plugin.settings.scanIntervalMinutes))
					.onChange(async (value) => {
						const parsed = Number.parseInt(value, 10);
						this.plugin.settings.scanIntervalMinutes = Number.isFinite(parsed)
							? Math.max(0, parsed)
							: 0;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Notify on merge")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.notifyOnMerge)
					.onChange(async (value) => {
						this.plugin.settings.notifyOnMerge = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Move conflict files to trash")
			.setDesc(
				"After a successful merge, trash vault files; config-folder conflicts are deleted.",
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.trashConflictFiles)
					.onChange(async (value) => {
						this.plugin.settings.trashConflictFiles = value;
						await this.plugin.saveSettings();
					}),
			);
	}
}
