import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const manifest = readJson("../package.json");
const installedMermaid = readJson("../node_modules/mermaid/package.json");

describe("package.json", () => {
	it("pins one exact Mermaid version, because `npm install -g` ignores the lockfile", () => {
		expect(manifest.dependencies.mermaid).toMatch(/^\d+\.\d+\.\d+$/);
		expect(installedMermaid.version).toBe(manifest.dependencies.mermaid);
	});

	it("supports exactly the Node versions the pinned Mermaid supports", () => {
		expect(manifest.engines.node).toBe(installedMermaid.engines.node);
	});
});
