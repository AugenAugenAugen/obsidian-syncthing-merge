function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Prefer the value that carries more information (Obsidian Sync–style key union). */
export function mergeJsonValues(
	a: unknown | undefined,
	b: unknown | undefined,
): unknown {
	if (a === undefined) return b;
	if (b === undefined) return a;

	const sa = JSON.stringify(a);
	const sb = JSON.stringify(b);
	if (sa === sb) return a;

	if (Array.isArray(a) && Array.isArray(b)) {
		const seen = new Set<string>();
		const out: unknown[] = [];
		for (const item of [...a, ...b]) {
			const key = JSON.stringify(item);
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(item);
		}
		return out;
	}

	if (isPlainObject(a) && isPlainObject(b)) {
		const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
		const out: Record<string, unknown> = {};
		for (const key of keys) {
			out[key] = mergeJsonValues(a[key], b[key]);
		}
		return out;
	}

	// Primitive / type mismatch: keep the richer scalar (e.g. full path vs empty string).
	const lenA = sa.length;
	const lenB = sb.length;
	if (lenA !== lenB) return lenA > lenB ? a : b;
	return a;
}

export function mergeJsonDocuments(
	base: unknown,
	conflict: unknown,
): unknown {
	if (isPlainObject(base) && isPlainObject(conflict)) {
		const keys = new Set([...Object.keys(base), ...Object.keys(conflict)]);
		const out: Record<string, unknown> = {};
		for (const key of keys) {
			out[key] = mergeJsonValues(base[key], conflict[key]);
		}
		return out;
	}
	return mergeJsonValues(base, conflict);
}

export function parseJson(text: string): unknown {
	return JSON.parse(text) as unknown;
}

export function formatJson(value: unknown): string {
	return `${JSON.stringify(value, null, 2)}\n`;
}
