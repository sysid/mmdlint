import { describe, expect, it } from "vitest";
import { extractMermaidBlocks, validateMarkdown } from "./index.js";

describe("extractMermaidBlocks", () => {
	it("finds a fenced mermaid block and reports its 1-based start line", () => {
		const markdown = "# Title\n\n```mermaid\nflowchart TD\n  A --> B\n```\n\nprose\n";

		const blocks = extractMermaidBlocks(markdown);

		expect(blocks).toHaveLength(1);
		expect(blocks[0].startLine).toBe(3);
		expect(blocks[0].code).toContain("flowchart TD");
	});

	it("ignores non-mermaid code fences", () => {
		expect(extractMermaidBlocks("```js\nconst x = 1;\n```\n")).toHaveLength(0);
	});

	it("finds multiple blocks and numbers them", () => {
		const markdown = "```mermaid\nflowchart TD\n A-->B\n```\n```mermaid\nsequenceDiagram\n A->>B: hi\n```\n";

		const blocks = extractMermaidBlocks(markdown);

		expect(blocks.map((block) => block.index)).toEqual([1, 2]);
	});
});

describe("extractMermaidBlocks ignores Mermaid examples that are only literal text", () => {
	it("inside a longer backtick fence", () => {
		const markdown = "````markdown\n```mermaid\nflowchart TD\n```\n````\n";

		expect(extractMermaidBlocks(markdown)).toEqual([]);
	});

	it("inside a tilde fence", () => {
		const markdown = "~~~markdown\n```mermaid\nflowchart TD\n```\n~~~\n";

		expect(extractMermaidBlocks(markdown)).toEqual([]);
	});

	it("in a 4-space indented code block", () => {
		const markdown = "Example:\n\n    ```mermaid\n    flowchart TD\n    ```\n";

		expect(extractMermaidBlocks(markdown)).toEqual([]);
	});
});

describe("extractMermaidBlocks finds every CommonMark fence whose first info-string word is mermaid", () => {
	it("tilde fence", () => {
		const markdown = "# Title\n\n~~~mermaid\nflowchart TD\n~~~\n";

		expect(extractMermaidBlocks(markdown)).toEqual([{ index: 1, startLine: 3, code: "flowchart TD\n" }]);
	});

	it("fence of four or more backticks", () => {
		const markdown = "````mermaid\nflowchart TD\n````\n\n`````mermaid\nflowchart LR\n`````\n";

		expect(extractMermaidBlocks(markdown)).toEqual([
			{ index: 1, startLine: 1, code: "flowchart TD\n" },
			{ index: 2, startLine: 5, code: "flowchart LR\n" },
		]);
	});

	it("extra info-string text after mermaid", () => {
		const markdown = '\n```mermaid title="Flow" {1}\nflowchart TD\n```\n';

		expect(extractMermaidBlocks(markdown)).toEqual([{ index: 1, startLine: 2, code: "flowchart TD\n" }]);
	});

	it("but not a fence whose first word merely starts with mermaid, or that names mermaid later", () => {
		const markdown = "```mermaidjs\nflowchart TD\n```\n\n```js mermaid\nconst x = 1;\n```\n";

		expect(extractMermaidBlocks(markdown)).toEqual([]);
	});

	it("closing fence longer than the opening fence", () => {
		const markdown = "```mermaid\nflowchart TD\n`````\n\nprose\n\n```mermaid\nflowchart LR\n```\n";

		expect(extractMermaidBlocks(markdown)).toEqual([
			{ index: 1, startLine: 1, code: "flowchart TD\n" },
			{ index: 2, startLine: 7, code: "flowchart LR\n" },
		]);
	});

	it("unclosed fence, which runs to the end of the document", () => {
		const markdown = "prose\n\n```mermaid\nflowchart TD\n  A --> B\n";

		expect(extractMermaidBlocks(markdown)).toEqual([{ index: 1, startLine: 3, code: "flowchart TD\n  A --> B\n" }]);
	});

	it("inside list items, even when indented four or more spaces, without the list indentation", () => {
		const markdown = [
			"- item", // 1
			"", // 2
			"  ```mermaid", // 3
			"  flowchart TD",
			"  ```",
			"  - nested", // 6
			"", // 7
			"    ```mermaid", // 8
			"    flowchart LR",
			"    ```",
			"",
		].join("\n");

		expect(extractMermaidBlocks(markdown)).toEqual([
			{ index: 1, startLine: 3, code: "flowchart TD\n" },
			{ index: 2, startLine: 8, code: "flowchart LR\n" },
		]);
	});

	it("inside a list nested ten levels deep", () => {
		const listItems = Array.from({ length: 10 }, (_, depth) => `${"  ".repeat(depth)}- item`);
		const indent = "  ".repeat(10);
		const markdown = [...listItems, "", `${indent}\`\`\`mermaid`, `${indent}flowchart TD`, `${indent}\`\`\``].join(
			"\n",
		);

		expect(extractMermaidBlocks(markdown)).toEqual([{ index: 1, startLine: 12, code: "flowchart TD\n" }]);
	});

	it("inside a blockquote, without the > markers", () => {
		const markdown = "> quote\n>\n> ```mermaid\n> flowchart TD\n>   A --> B\n> ```\n";

		expect(extractMermaidBlocks(markdown)).toEqual([{ index: 1, startLine: 3, code: "flowchart TD\n  A --> B\n" }]);
	});
});

describe("extractMermaidBlocks keeps accepting", () => {
	it("CRLF line endings", () => {
		const markdown = "# Title\r\n\r\n```mermaid\r\nflowchart TD\r\n  A --> B\r\n```\r\n";

		const blocks = extractMermaidBlocks(markdown);

		expect(blocks).toHaveLength(1);
		expect(blocks[0].startLine).toBe(3);
		expect(blocks[0].code.split(/\r?\n/)).toEqual(["flowchart TD", "  A --> B", ""]);
	});

	it("a space between the fence and mermaid", () => {
		const markdown = "\n``` mermaid\nflowchart TD\n```\n";

		expect(extractMermaidBlocks(markdown)).toEqual([{ index: 1, startLine: 2, code: "flowchart TD\n" }]);
	});
});

describe("validateMarkdown", () => {
	it("passes a syntactically valid diagram", async () => {
		const markdown = "```mermaid\nflowchart TD\n  A --> B\n```\n";

		const [result] = await validateMarkdown(markdown);

		expect(result.ok).toBe(true);
	});

	it("flags a semicolon in a sequence message (the classic mmdc failure)", async () => {
		const markdown = "```mermaid\nsequenceDiagram\n  A->>B: do x; do y\n```\n";

		const [result] = await validateMarkdown(markdown);

		expect(result.ok).toBe(false);
		expect(result.error).toBeTruthy();
	});
});

describe("validateMarkdown error message", () => {
	it("returns Mermaid's parser message verbatim: its line numbers count lines inside the diagram", async () => {
		const markdown = [
			"# Title", // Markdown line 1
			"", // 2
			"```mermaid", // 3
			"sequenceDiagram", // 4, diagram line 1
			"  A->>B: do x; do y", // 5, diagram line 2  <- error
			"```",
		].join("\n");

		const [result] = await validateMarkdown(markdown);

		expect(result.error).toMatch(/^Parse error on line 2:/);
	});

	it("keeps the full parser message: excerpt, caret and expected tokens", async () => {
		const markdown = "```mermaid\nsequenceDiagram\n  A->>B: do x; do y\n```\n";

		const [result] = await validateMarkdown(markdown);

		const lines = (result.error ?? "").split("\n");
		expect(lines).toHaveLength(4);
		expect(lines[1]).toContain("A->>B: do x; do y");
		expect(lines[2]).toMatch(/^-+\^$/);
		expect(lines[3]).toMatch(/got 'NEWLINE'$/);
	});

	it("does not rewrite diagram text that mermaid echoes back in the excerpt", async () => {
		const markdown = "```mermaid\nflowchart LR\n  A[fail on line 1]-->(B\n```\n";

		const [result] = await validateMarkdown(markdown);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("fail on line 1");
	});

	it("reports no error line of its own; the block's location is its startLine", async () => {
		const markdown = "\n```mermaid\nflowchart LR\n  A-->(B\n```\n";

		const [result] = await validateMarkdown(markdown);

		expect(result.startLine).toBe(2);
		expect(result).not.toHaveProperty("errorLine");
	});
});
