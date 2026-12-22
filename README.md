# mmdlint

[![CI](https://github.com/sysid/mmdlint/actions/workflows/ci.yml/badge.svg)](https://github.com/sysid/mmdlint/actions/workflows/ci.yml)

Validate [Mermaid](https://mermaid.js.org/) diagram syntax inside Markdown — **headless, no browser**.

`mermaid-cli` (`mmdc`) only validates by *rendering*, which launches Chromium and fails in headless or
sandboxed CI. `mmdlint` calls Mermaid's own parser (`mermaid.parse`) against an in-process
[jsdom](https://github.com/jsdom/jsdom) DOM, so it reports the exact same syntax errors `mmdc` would — without
a browser. It validates only; it never rewrites your diagrams.

## Install

```bash
npm install -g @sysid/mmdlint
```

## Usage

```bash
mmdlint docs/PROJECT.md README.md
```

```
ok    docs/PROJECT.md:42 #1 [flowchart LR]
FAIL  docs/PROJECT.md:88 #2 [sequenceDiagram]: Parse error on line 2:
      ...  A->>B: do x; do y
      ----------------------^
      Expecting 'SOLID_ARROW', ..., got 'NEWLINE'

1/2 mermaid blocks valid (1 failed)
```

- Each fenced `mermaid` block is reported as `ok`/`FAIL` with `file:line #blockIndex`, where `line` is the
  block's opening fence.
- Blocks are detected following [CommonMark](https://spec.commonmark.org/0.31.2/#fenced-code-blocks): fences of
  three or more backticks or tildes whose first info-string word is `mermaid`, also inside list items and blockquotes.
  Examples that are only literal text (inside another fence, or in a code block indented by four spaces) are ignored.
- On `FAIL`, Mermaid's parser message follows verbatim: excerpt, `^` caret, expected tokens. Its `line N` (and, for
  newer diagram types such as `pie`, its `column` and `offset`) is relative to the diagram, not the file:
  - Simple case: the error is on Markdown line *fence line + N*. Above: `88 + 2` → line 90.
  - Mermaid removes frontmatter, `%%{init}%%` directives, `%%` comments and, for some diagram types, blank lines
    before parsing. If any of these precede the error, N undercounts; use the excerpt to find the line.
- Exit code `0` if every block parses, `1` if any block fails or a file cannot be read — wire it into CI or a pre-commit hook.

### JSON output

`mmdlint --json` prints the same results for scripts, with each block's source, so they need not find the blocks
themselves. Exit codes are the same; everything, including read errors, goes to stdout.

```json
[
  {
    "file": "docs/PROJECT.md",
    "blocks": [
      { "index": 1, "startLine": 42, "code": "flowchart LR\n  A --> B\n", "ok": true },
      { "index": 2, "startLine": 88, "code": "sequenceDiagram\n  ...", "ok": false, "error": "Parse error on line 2:\n..." }
    ]
  },
  { "file": "docs/missing.md", "error": "ENOENT: no such file or directory, open 'docs/missing.md'" }
]
```

`startLine` is the line of the opening fence, so line `N` of `code` is line `startLine + N` of the file. A file without
Mermaid blocks has an empty `blocks` list.

### Library path

`mmdlint --mermaid-path` prints the path of the bundled Mermaid's browser build (`mermaid.min.js`), so a page can draw
with exactly the version that validated the diagram. That version is pinned to the one github.com renders with.

## Why this exists

Common Mermaid pitfalls render fine on mermaid.live but fail strict parsers (`mmdc`, GitHub server-side): a
`;` is a statement separator (fatal inside sequence messages and node labels), literal `\n` does not line-break
(use `<br/>`), labels with parens/colons/`==` must be quoted, and so on. `mmdlint` catches these in a
red-green loop instead of by eyeballing.

## API

```ts
import { validateMarkdown, extractMermaidBlocks, validateMermaid } from "@sysid/mmdlint";

const results = await validateMarkdown(markdownString);
// [{ index, startLine, code, ok, error? }, ...]  — error is Mermaid's parser message, verbatim
```

## Development

```bash
make install   # npm install
make check     # biome lint + tsc typecheck + vitest
make build     # tsc -> dist/
make check-mermaid    # does GitHub render with the pinned Mermaid version?
make update-mermaid   # pin the version GitHub renders with
make all       # check + build
make help      # all targets
```

## License

MIT
