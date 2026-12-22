import { JSDOM } from "jsdom";
import MarkdownIt from "markdown-it";

export interface MermaidBlock {
	/** 1-based position among the mermaid blocks in the document. */
	index: number;
	/** 1-based line of the opening fence. */
	startLine: number;
	/** The diagram source, without the fences and any list indentation or `>` markers; line endings are `\n`. */
	code: string;
}

export interface DiagramResult {
	ok: boolean;
	/**
	 * Mermaid's parser message, verbatim, when ok is false. Its "line N" counts lines of Mermaid's preprocessed
	 * diagram (frontmatter, %%{directives}%%, %% comments and some blank lines removed), not lines of the input.
	 */
	error?: string;
}

export type BlockResult = MermaidBlock & DiagramResult;

// The strict CommonMark preset. A real parser, because whether a ``` line opens a block depends on what encloses it:
// a longer fence, an indented code block, a list item or a blockquote.
// ponytail: content nested deeper than maxNesting is skipped silently. The preset's 20 is only ten nested lists; 100 is
// markdown-it's own default. Raise it if a real document ever gets there.
const commonMark = new MarkdownIt("commonmark", { maxNesting: 100 });

/** Extract every fenced mermaid block from Markdown, following CommonMark, with its 1-based start line. */
export function extractMermaidBlocks(markdown: string): MermaidBlock[] {
	const blocks: MermaidBlock[] = [];
	for (const token of commonMark.parse(markdown, {})) {
		if (token.type !== "fence" || token.map === null) continue;
		const [language] = token.info.trim().split(/\s+/);
		if (language !== "mermaid") continue;
		// token.map is the 0-based, half-open [start, end) line range, starting at the opening fence.
		blocks.push({ index: blocks.length + 1, startLine: token.map[0] + 1, code: token.content });
	}
	return blocks;
}

interface MermaidApi {
	parse(text: string): Promise<unknown>;
	initialize(config: Record<string, unknown>): void;
}

let mermaidLoad: Promise<MermaidApi> | null = null;

// Mermaid's parse() pulls in DOMPurify, which needs a DOM. mmdc supplies one via a real browser (Chromium),
// which is unavailable in headless/sandboxed CI; jsdom supplies the same DOM in-process. Loaded once, lazily,
// because the globals must be set before mermaid is imported.
async function loadMermaid(): Promise<MermaidApi> {
	if (mermaidLoad === null) {
		mermaidLoad = (async () => {
			const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
			for (const key of ["window", "document", "DOMParser", "Node", "HTMLElement", "SVGElement"]) {
				try {
					(globalThis as Record<string, unknown>)[key] = (dom.window as unknown as Record<string, unknown>)[key];
				} catch {
					// Some globals (e.g. navigator) are read-only in newer Node; mermaid does not need them for parsing.
				}
			}
			const mermaid = (await import("mermaid")).default as unknown as MermaidApi;
			mermaid.initialize({ startOnLoad: false, securityLevel: "loose" });
			return mermaid;
		})();
	}
	return mermaidLoad;
}

/** Validate a single diagram body. Returns ok=false with Mermaid's full parser message on a syntax error. */
export async function validateMermaid(code: string): Promise<DiagramResult> {
	const mermaid = await loadMermaid();
	try {
		await mermaid.parse(code);
		return { ok: true };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : String(error) };
	}
}

/** Validate every mermaid block in a Markdown document, in order. */
export async function validateMarkdown(markdown: string): Promise<BlockResult[]> {
	const results: BlockResult[] = [];
	for (const block of extractMermaidBlocks(markdown)) {
		results.push({ ...block, ...(await validateMermaid(block.code)) });
	}
	return results;
}
