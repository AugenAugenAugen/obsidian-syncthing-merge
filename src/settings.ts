export interface SyncthingMergeSettings {
	autoMergeObsidianJson: boolean;
	scanOnStartup: boolean;
	scanIntervalMinutes: number;
	notifyOnMerge: boolean;
	trashConflictFiles: boolean;
}

export const DEFAULT_SETTINGS: SyncthingMergeSettings = {
	autoMergeObsidianJson: true,
	scanOnStartup: true,
	scanIntervalMinutes: 5,
	notifyOnMerge: true,
	trashConflictFiles: true,
};
