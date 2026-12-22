import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "./cli.js";

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const expectedVersion = manifest.version;

describe("mmdlint --version", () => {
	it("prints the package.json version and exits 0", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});

		const code = await main(["--version"]);

		expect(code).toBe(0);
		expect(log).toHaveBeenCalledWith(expectedVersion);
		log.mockRestore();
	});

	it("accepts the -v short flag", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});

		const code = await main(["-v"]);

		expect(code).toBe(0);
		expect(log).toHaveBeenCalledWith(expectedVersion);
		log.mockRestore();
	});
});

describe("mmdlint --mermaid-path", () => {
	it("prints the absolute path of the browser bundle of the Mermaid it parses with, and exits 0", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});

		const code = await main(["--mermaid-path"]);

		expect(code).toBe(0);
		expect(log).toHaveBeenCalledTimes(1);
		const path = String(log.mock.calls[0][0]);
		expect(isAbsolute(path)).toBe(true);
		expect(basename(path)).toBe("mermaid.min.js");
		const mermaid = JSON.parse(readFileSync(join(dirname(path), "../package.json"), "utf8"));
		expect(mermaid.version).toBe(manifest.dependencies.mermaid);
		expect(readFileSync(path, "utf8")).toContain(`"${mermaid.version}"`);
		log.mockRestore();
	});
});

describe("mmdlint FAIL report", () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "mmdlint-"));
	});
	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("points at the block's opening fence and prints Mermaid's full parser message, indented", async () => {
		const file = join(dir, "doc.md");
		writeFileSync(
			file,
			[
				"# Doc", // 1
				"", // 2
				"```mermaid", // 3  <- reported location
				"sequenceDiagram", // diagram line 1
				"  A->>B: do x; do y", // diagram line 2  <- error, as Mermaid numbers it
				"```",
				"",
			].join("\n"),
		);
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		const log = vi.spyOn(console, "log").mockImplementation(() => {});

		const code = await main([file]);

		expect(code).toBe(1);
		const report = String(err.mock.calls[0][0]).split("\n");
		expect(report[0]).toBe(`FAIL  ${file}:3 #1 [sequenceDiagram]: Parse error on line 2:`);
		expect(report[1]).toMatch(/^ {6}\S.*A->>B: do x; do y$/);
		expect(report[2]).toMatch(/^ {6}-+\^$/);
		expect(report[3]).toMatch(/^ {6}Expecting .*got 'NEWLINE'$/);
		err.mockRestore();
		log.mockRestore();
	});

	it("exits 1 for a broken diagram in a tilde fence instead of skipping it", async () => {
		const file = join(dir, "tilde.md");
		writeFileSync(file, "# Doc\n\n~~~mermaid\nsequenceDiagram\n  A->>B: do x; do y\n~~~\n");
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		const log = vi.spyOn(console, "log").mockImplementation(() => {});

		const code = await main([file]);

		expect(code).toBe(1);
		expect(String(err.mock.calls[0][0])).toContain(`FAIL  ${file}:3 #1 [sequenceDiagram]`);
		err.mockRestore();
		log.mockRestore();
	});
});
