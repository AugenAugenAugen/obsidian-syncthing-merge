import { describe, expect, it } from "vitest";
import {
	isDeviceLocalSettings,
	isObsidianSettingsJson,
	parseConflictPath,
} from "../src/conflict-parser";
import { formatJson, mergeJsonDocuments } from "../src/json-merge";

describe("parseConflictPath", () => {
	it("parses syncthing conflict filenames", () => {
		expect(
			parseConflictPath(
				".obsidian/app.sync-conflict-20260716-101343-ZVRU3O6.json",
			),
		).toEqual({
			conflictPath: ".obsidian/app.sync-conflict-20260716-101343-ZVRU3O6.json",
			basePath: ".obsidian/app.json",
			timestamp: "20260716-101343",
			deviceId: "ZVRU3O6",
			extension: ".json",
		});
	});
});

describe("mergeJsonDocuments", () => {
	it("unions keys from phone-minimal and desktop-full app.json", () => {
		const desktop = {
			attachmentFolderPath: "99 - Meta/attachments",
			newFileFolderPath: "05 - Fleeting",
			alwaysUpdateLinks: true,
			readableLineLength: false,
		};
		const phone = {
			alwaysUpdateLinks: true,
			mobileToolbarCommands: ["editor:undo", "editor:redo"],
		};

		const merged = mergeJsonDocuments(desktop, phone) as Record<string, unknown>;
		expect(merged.attachmentFolderPath).toBe("99 - Meta/attachments");
		expect(merged.newFileFolderPath).toBe("05 - Fleeting");
		expect(merged.readableLineLength).toBe(false);
		expect(merged.mobileToolbarCommands).toEqual([
			"editor:undo",
			"editor:redo",
		]);
	});

	it("merges arrays without duplicates", () => {
		const merged = mergeJsonDocuments(
			{ tags: ["a", "b"] },
			{ tags: ["b", "c"] },
		) as Record<string, unknown>;
		expect(merged.tags).toEqual(["a", "b", "c"]);
	});
});

describe("path helpers", () => {
	it("detects obsidian settings json", () => {
		expect(isObsidianSettingsJson(".obsidian/app.json")).toBe(true);
		expect(isObsidianSettingsJson("notes/foo.json")).toBe(false);
	});

	it("skips device-local workspace files", () => {
		expect(isDeviceLocalSettings(".obsidian/workspace.json")).toBe(true);
		expect(isDeviceLocalSettings(".obsidian/app.json")).toBe(false);
	});
});

describe("formatJson", () => {
	it("writes trailing newline", () => {
		expect(formatJson({ a: 1 })).toBe('{\n  "a": 1\n}\n');
	});
});
