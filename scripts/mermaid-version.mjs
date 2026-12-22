// Compare the pinned Mermaid version with the one github.com renders with.
//
//   node scripts/mermaid-version.mjs print   GitHub's version on stdout
//   node scripts/mermaid-version.mjs check   exit 0 same, 1 different, 2 GitHub's version unreadable
//
// GitHub publishes the version nowhere, so it is read from the script of its Mermaid renderer page. That page
// is undocumented: when it changes, this must fail instead of guessing. The script is searched, never executed.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RENDERER_PAGE = "https://viewscreen.githubusercontent.com/markdown/mermaid";
const RENDERER_SCRIPT = /\/static\/assets\/mermaidMarkdown-[\w-]+\.js/;
// Mermaid's render call: renderer.draw(text, id, "12.3.0", diagram). The other names are minified.
const DRAW_CALL_VERSION = /\.draw\(\s*[\w$]+\s*,\s*[\w$]+\s*,\s*"([^"]*)"/g;
const PLAIN_VERSION = /^\d+\.\d+\.\d+$/;

export function findMermaidVersion(bundle) {
	const versions = [...new Set([...bundle.matchAll(DRAW_CALL_VERSION)].map((match) => match[1]))];
	if (versions.length === 0) {
		throw new Error("no Mermaid version in the renderer script");
	}
	if (versions.length > 1) {
		throw new Error(`several versions in the renderer script: ${versions.join(", ")}`);
	}
	if (!PLAIN_VERSION.test(versions[0])) {
		throw new Error(`"${versions[0]}" is not a plain X.Y.Z version`);
	}
	return versions[0];
}

async function readGithubVersion(fetch) {
	const get = async (url) => {
		const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
		if (!response.ok) {
			throw new Error(`HTTP ${response.status} from ${url}`);
		}
		return response.text();
	};
	const script = (await get(RENDERER_PAGE)).match(RENDERER_SCRIPT);
	if (script === null) {
		throw new Error(`no renderer script on ${RENDERER_PAGE}`);
	}
	return findMermaidVersion(await get(new URL(script[0], RENDERER_PAGE)));
}

export async function main([command], { fetch, pin }) {
	if (command !== "print" && command !== "check") {
		console.error("Usage: mermaid-version.mjs print|check");
		return 2;
	}
	let github;
	try {
		github = await readGithubVersion(fetch);
	} catch (error) {
		// fetch reports every network problem as "fetch failed"; what happened (DNS, proxy, certificate) is in the cause.
		const cause = error.cause ? ` (${error.cause.code ?? error.cause.message})` : "";
		console.error(`Cannot read GitHub's Mermaid version: ${error.message}${cause}`);
		return 2;
	}
	if (command === "print") {
		console.log(github);
		return 0;
	}
	if (github !== pin) {
		console.error(`GitHub renders with Mermaid ${github}, mmdlint pins ${pin}. Run: make update-mermaid`);
		return 1;
	}
	console.log(`Mermaid ${pin}: same as GitHub`);
	return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
	process.exitCode = await main(process.argv.slice(2), { fetch, pin: manifest.dependencies.mermaid });
}
