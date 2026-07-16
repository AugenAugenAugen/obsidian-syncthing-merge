/** Syncthing: note.md.sync-conflict-20260716-101343-ZVRU3O6.md */
export const CONFLICT_RE =
	/^(.+)\.sync-conflict-(\d{8}-\d{6})-([A-Z0-9]{7})(\.[^.]+)$/;

export interface ParsedConflict {
	conflictPath: string;
	basePath: string;
	timestamp: string;
	deviceId: string;
	extension: string;
}

export function parseConflictPath(path: string): ParsedConflict | null {
	const name = path.split("/").pop() ?? path;
	const match = name.match(CONFLICT_RE);
	if (!match) return null;

	const [, baseName, timestamp, deviceId, extension] = match;
	const dir = path.slice(0, path.length - name.length);
	return {
		conflictPath: path,
		basePath: `${dir}${baseName}${extension}`,
		timestamp,
		deviceId,
		extension,
	};
}

export function isObsidianSettingsJson(basePath: string): boolean {
	return (
		basePath.startsWith(".obsidian/") &&
		basePath.endsWith(".json") &&
		!basePath.includes("/node_modules/")
	);
}

export function isDeviceLocalSettings(basePath: string): boolean {
	const file = basePath.slice(".obsidian/".length);
	return (
		file === "workspace.json" ||
		file === "workspace-mobile.json" ||
		file === "workspaces.json" ||
		file.startsWith("workspace-") ||
		file === "graph.json"
	);
}
