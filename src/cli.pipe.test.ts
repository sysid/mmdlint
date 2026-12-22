import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

// Needs the real program: the pipe holds 64 KB, and exiting before the rest is written cuts the output off.
it("mmdlint --json writes output larger than a pipe buffer completely", () => {
	execFileSync("npx", ["tsc"], { cwd: root });
	const dir = mkdtempSync(join(tmpdir(), "mmdlint-"));
	const file = join(dir, "large.md");
	const label = "x".repeat(2000);
	writeFileSync(file, `\`\`\`mermaid\nflowchart LR\n  a["${label}"] --> b\n\`\`\`\n\n`.repeat(200));

	const { status, stdout } = spawnSync(process.execPath, [join(root, "dist/cli.js"), "--json", file], {
		encoding: "utf8",
		maxBuffer: 10_000_000,
	});
	rmSync(dir, { recursive: true, force: true });

	expect(stdout.length).toBeGreaterThan(400_000);
	expect(JSON.parse(stdout)[0].blocks).toHaveLength(200);
	expect(status).toBe(0);
});
