import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findMermaidVersion, main } from "./mermaid-version.mjs";

const PAGE = '<html><script src="/static/assets/mermaidMarkdown-d981bffb.js" type="text/javascript"></script></html>';
const bundleWith = (version) =>
	`try{await C.renderer.draw(e,t,"${version}",C)}catch(a){throw It.draw(e,t,"${version}"),a}` +
	'a.version="3.5.0";globalThis.injected??={version:"0.0.0"}';

// GitHub serves the page first, then the bundle the page names.
const github = (page, bundle) => async (url) => ({
	ok: true,
	status: 200,
	text: async () => (String(url).endsWith(".js") ? bundle : page),
});

describe("findMermaidVersion", () => {
	it("reads the version from Mermaid's draw calls and ignores other version strings", () => {
		expect(findMermaidVersion(bundleWith("12.3.0"))).toBe("12.3.0");
	});

	it("reads it whatever names the minifier picks", () => {
		expect(findMermaidVersion('$a.draw(_1,$2,"12.3.0",x)')).toBe("12.3.0");
	});

	it("refuses a bundle without a version", () => {
		expect(() => findMermaidVersion('a.version="3.5.0"')).toThrow(/no Mermaid version/);
	});

	it("refuses to choose between two versions", () => {
		expect(() => findMermaidVersion(bundleWith("12.3.0") + bundleWith("12.4.0"))).toThrow(/12\.3\.0, 12\.4\.0/);
	});

	it("refuses anything but X.Y.Z, because the value is passed to npm install", () => {
		expect(() => findMermaidVersion(bundleWith("12.3.0 --global"))).toThrow(/not a plain X\.Y\.Z/);
		expect(() => findMermaidVersion(bundleWith("13.0.0-beta.8"))).toThrow(/not a plain X\.Y\.Z/);
	});
});

describe("mermaid-version", () => {
	let log;
	let error;
	beforeEach(() => {
		log = vi.spyOn(console, "log").mockImplementation(() => {});
		error = vi.spyOn(console, "error").mockImplementation(() => {});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("print: writes only the version to stdout, for use in a make target", async () => {
		const code = await main(["print"], { fetch: github(PAGE, bundleWith("12.3.0")), pin: "11.15.0" });

		expect(code).toBe(0);
		expect(log.mock.calls).toEqual([["12.3.0"]]);
	});

	it("check: passes when the pin is GitHub's version", async () => {
		const code = await main(["check"], { fetch: github(PAGE, bundleWith("12.3.0")), pin: "12.3.0" });

		expect(code).toBe(0);
	});

	it.each([
		["older", "11.15.0"],
		["newer", "13.0.0"],
		["one patch off", "12.3.1"],
	])("check: exits 1 and names both versions when the pin is %s", async (_, pin) => {
		const code = await main(["check"], { fetch: github(PAGE, bundleWith("12.3.0")), pin });

		expect(code).toBe(1);
		expect(error.mock.calls[0][0]).toContain("12.3.0");
		expect(error.mock.calls[0][0]).toContain(pin);
	});

	it.each([
		["the page names no Mermaid script", github("<html></html>", "")],
		["the bundle has no version", github(PAGE, "")],
		["GitHub answers with an error", async () => ({ ok: false, status: 503, text: async () => "" })],
		[
			"GitHub is unreachable",
			async () => {
				throw new TypeError("fetch failed");
			},
		],
	])("check: exits 2 with its own message when %s", async (_, fetch) => {
		const code = await main(["check"], { fetch, pin: "12.3.0" });

		expect(code).toBe(2);
		expect(error.mock.calls[0][0]).toMatch(/^Cannot read GitHub's Mermaid version: /);
	});

	it("names the network error behind Node's bare 'fetch failed'", async () => {
		const cause = Object.assign(new Error("getaddrinfo ENOTFOUND host"), { code: "ENOTFOUND" });
		const fetch = async () => {
			throw new TypeError("fetch failed", { cause });
		};

		const code = await main(["check"], { fetch, pin: "12.3.0" });

		expect(code).toBe(2);
		expect(error.mock.calls[0][0]).toContain("ENOTFOUND");
	});

	it("rejects an unknown command", async () => {
		expect(await main([], { fetch: github(PAGE, ""), pin: "12.3.0" })).toBe(2);
	});
});
