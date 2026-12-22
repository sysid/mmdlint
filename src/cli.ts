#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { type BlockResult, validateMarkdown } from "./index.js";

const USAGE = `mmdlint — validate Mermaid diagram syntax in Markdown, headless (no browser).

Usage:
  mmdlint [--json] <file.md> [file.md ...]

Options:
  -h, --help      show this help
  -v, --version   print version
  --json          print the results as JSON, with each block's line and source
  --mermaid-path  print the path of the bundled Mermaid's browser build (mermaid.min.js)

Reports each fenced \`\`\`mermaid block as ok/FAIL with the failing line and parser message.
Exit code 0 when every block parses, 1 when any block fails or a file cannot be read.`;

// Read the version from the shipped package.json (one level above this file in both src/ and dist/).
function readVersion(): string {
	return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}

// Resolved from this module, so it is the copy validateMarkdown() imports, wherever npm put it.
function mermaidPath(): string {
	return createRequire(import.meta.url).resolve("mermaid/dist/mermaid.min.js");
}

/** What --json prints for each file: its blocks, or why it could not be read. */
type FileReport = { file: string; blocks: BlockResult[] } | { file: string; error: string };

async function checkFile(file: string): Promise<FileReport> {
	let content: string;
	try {
		content = readFileSync(file, "utf8");
	} catch (error) {
		return { file, error: error instanceof Error ? error.message : String(error) };
	}
	return { file, blocks: await validateMarkdown(content) };
}

async function printJson(files: string[]): Promise<number> {
	const reports: FileReport[] = [];
	for (const file of files) {
		reports.push(await checkFile(file));
	}
	console.log(JSON.stringify(reports, null, 2));
	return reports.every((report) => "blocks" in report && report.blocks.every((block) => block.ok)) ? 0 : 1;
}

export async function main(argv: string[]): Promise<number> {
	if (argv.includes("-h") || argv.includes("--help")) {
		console.log(USAGE);
		return 0;
	}
	if (argv.includes("-v") || argv.includes("--version")) {
		console.log(readVersion());
		return 0;
	}
	if (argv.includes("--mermaid-path")) {
		console.log(mermaidPath());
		return 0;
	}
	const files = argv.filter((arg) => !arg.startsWith("-"));
	if (files.length === 0) {
		console.error(USAGE);
		return 1;
	}
	if (argv.includes("--json")) {
		return printJson(files);
	}

	let okCount = 0;
	let failCount = 0;
	let readErrors = 0;
	for (const file of files) {
		const report = await checkFile(file);
		if ("error" in report) {
			readErrors++;
			console.error(`error  ${file}: ${report.error}`);
			continue;
		}
		for (const result of report.blocks) {
			const firstLine =
				result.code
					.split("\n")
					.find((line) => line.trim())
					?.trim() ?? "";
			if (result.ok) {
				okCount++;
				console.log(`ok    ${file}:${result.startLine} #${result.index} [${firstLine}]`);
			} else {
				failCount++;
				// Indent every continuation line by the same 6 columns so the parser excerpt and its ^ caret stay aligned.
				const message = (result.error ?? "").trimEnd().replaceAll("\n", `\n${" ".repeat(6)}`);
				console.error(`FAIL  ${file}:${result.startLine} #${result.index} [${firstLine}]: ${message}`);
			}
		}
	}

	const summary = `\n${okCount}/${okCount + failCount} mermaid blocks valid`;
	const suffix = [failCount ? `${failCount} failed` : "", readErrors ? `${readErrors} unreadable file(s)` : ""]
		.filter(Boolean)
		.join(", ");
	console.log(suffix ? `${summary} (${suffix})` : summary);
	return failCount > 0 || readErrors > 0 ? 1 : 0;
}

// Run only when executed as the CLI, not when imported by tests. realpath on both sides so a
// global-bin symlink or `npm link` (argv[1] is the symlink) still matches this module's real path.
function isRunAsScript(): boolean {
	try {
		return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
	} catch {
		return false;
	}
}

if (isRunAsScript()) {
	main(process.argv.slice(2)).then(
		// Not process.exit(): it drops whatever a pipe has not taken yet, which cuts large --json output off.
		(code) => {
			process.exitCode = code;
		},
		(error) => {
			console.error(error);
			process.exit(1);
		},
	);
}
