import { readFile } from "node:fs/promises";
import path from "node:path";
import * as prettier from "prettier";
import { describe, expect, test } from "vitest";

import * as plugin from "./index.ts";

function format(code: string, options: prettier.Options): Promise<string> {
	return prettier.format(code, {
		...options,
		parser: "markdown",
		plugins: [plugin],
	});
}

describe("index", () => {
	test.each([
		[""],
		[" ", ""],
		["This is a sentence.", "This is a sentence.\n"],
		[
			"This is a sentence `with. inline. code.`.",
			"This is a sentence `with. inline. code.`.\n",
		],
		["This is a sentence.\n"],
		["1. List.\n"],
		["## 1. List.\n"],
		["First sentence. Second sentence.", "First sentence.\nSecond sentence.\n"],
		[
			"First sentence.\tSecond sentence.",
			"First sentence.\nSecond sentence.\n",
		],
		[
			"First sentence.  \t\t  Second sentence.",
			"First sentence.\nSecond sentence.\n",
		],
		[
			"First sentence. Second sentence. Third sentence.",
			"First sentence.\nSecond sentence.\nThird sentence.\n",
		],
		["> First sentence.\n"],
		["> First sentence.\n> Second sentence.\n"],
		["This vs. that.\n"],
		["Hello! World.", "Hello!\nWorld.\n"],
		["Hello? World.", "Hello?\nWorld.\n"],
		["Hello! world.", "Hello! world.\n"],
		["Hello? world.", "Hello? world.\n"],
		[
			"First sentence! Second sentence! Third sentence.",
			"First sentence!\nSecond sentence!\nThird sentence.\n",
		],
		["e.g. first example.\n"],
		["E.g. first example.\n"],
		["ex. one.\n"],
		["Ex. one.\n"],
		["i.e. first example.\n"],
		["I.E. first example.\n"],

		// https://github.com/JoshuaKGoldberg/sentences-per-line/issues/938
		[
			[
				"> [!NOTE]",
				"> These values are the list of possible `process.platform`\n",
			].join("\n"),
			[
				"> [!NOTE]",
				"> These values are the list of possible `process.platform`\n",
			].join("\n"),
		],

		// https://github.com/JoshuaKGoldberg/sentences-per-line/issues/1135
		[
			["| A | B |", "| - | - |", "| Abc. Def. | Ghi |\n"].join("\n"),
			[
				"| A         | B   |",
				"| --------- | --- |",
				"| Abc. Def. | Ghi |\n",
			].join("\n"),
		],
		[
			["| A | B |", "| - | - |", "| Abc. Def. | Ghi. Jkl. |\n"].join("\n"),
			[
				"| A         | B         |",
				"| --------- | --------- |",
				"| Abc. Def. | Ghi. Jkl. |\n",
			].join("\n"),
		],
		[
			[
				"| A | B |",
				"| - | - |",
				"| Abc. Def. | Ghi. Jkl. |",
				"",
				"Abc. Def.\n",
			].join("\n"),
			[
				"| A         | B         |",
				"| --------- | --------- |",
				"| Abc. Def. | Ghi. Jkl. |",
				"",
				"Abc.",
				"Def.\n",
			].join("\n"),
		],
		// #1364: boundaries before/after inline structures split.
		[
			"First sentence ends here. [The link](#x) starts the next.",
			"First sentence ends here.\n[The link](#x) starts the next.\n",
		],
		[
			"Bold end here. **Bold end.** Next sentence follows.",
			"Bold end here.\n**Bold end.**\nNext sentence follows.\n",
		],
		[
			"First sentence ends here. **Bold start** of the next.",
			"First sentence ends here.\n**Bold start** of the next.\n",
		],
		[
			"One sentence. ![alt](img.png) Two sentence.",
			"One sentence.\n![alt](img.png) Two sentence.\n",
		],
		[
			"Passes here. `npm test` Fails hard.",
			"Passes here.\n`npm test` Fails hard.\n",
		],
		["Passes here. `npm test` fails.\n"],
		["See [the docs.](#d) Then go.", "See [the docs.](#d)\nThen go.\n"],
		[
			"Alpha ends. Beta continues. [Gamma](#g) starts. Delta follows.",
			"Alpha ends.\nBeta continues.\n[Gamma](#g) starts.\nDelta follows.\n",
		],
		["He said; She said.\n"],
		["First. [link](#x) more words.\n"],
		["Use `a. Then` mode.\n"],
		["First sentence.  \nSecond starts here.\n"],
	])("%j", async (input, expected = input) => {
		const actual = await format(input, { filepath: "test.md" });
		expect(actual).toBe(expected);
	});

	describe("snapshots", () => {
		const testDir = path.join(import.meta.dirname, "..", "testFixtures");

		test.each(["nested-list", "block-quote-multi"])("%s", async (name) => {
			const inputPath = path.join(testDir, `${name}.input.md`);
			const snapPath = path.join(testDir, `${name}.output.md`);

			const input = await readFile(inputPath, "utf-8");

			const output = await format(input, { filepath: inputPath });
			await expect(output).toMatchFileSnapshot(snapPath);
		});
	});

	describe("List", () => {
		test.each<[string, string, string]>([
			[
				"Single item",
				"- item with another line after.\nNew Line\n",
				"- item with another line after.\n  New Line\n",
			],
			[
				"Single item with nested item, both with multiple lines",
				[
					"- List item. New Line",
					"  - List item nested. New Line nested\n",
				].join("\n"),
				[
					"- List item.",
					"  New Line",
					"  - List item nested.",
					"    New Line nested\n",
				].join("\n"),
			],
			[
				"Single item with nested item, both with multiple lines",
				[
					"- List item A. New Line nested.",
					"- List item B",
					"- List item C. New Line",
					"  - List item nested D. New Line nested\n",
				].join("\n"),
				[
					"- List item A.",
					"  New Line nested.",
					"- List item B",
					"- List item C.",
					"  New Line",
					"  - List item nested D.",
					"    New Line nested\n",
				].join("\n"),
			],
		])("%s", async (_, input, expected = input) => {
			const actual = await format(input, { filepath: "test.md" });
			expect(actual).toBe(expected);
		});
	});

	test("Should not break before a link when the preceding word matches an entry in sentencesPerLineAdditionalAbbreviations", async () => {
		const input = "Cite Xu. [Wang](#w) said.\n";

		const actual = await format(input, {
			filepath: "test.md",
			sentencesPerLineAdditionalAbbreviations: ["Xu."],
		});
		expect(actual).toBe(input);
	});

	test("Should be idempotent for inline structure boundaries", async () => {
		const input = "First sentence ends here. [The link](#x) starts the next.\n";

		const once = await format(input, { filepath: "test.md" });
		const twice = await format(once, { filepath: "test.md" });

		expect(twice).toBe(once);
	});

	test("Should not break sentence when the final word matches an entry in sentencesPerLineAdditionalAbbreviations", async () => {
		const input = "i.e. I.M. Pei.";
		const expected = "i.e. I.M. Pei.\n";

		const actual = await format(input, {
			filepath: "test.md",
			sentencesPerLineAdditionalAbbreviations: ["I.M."],
		});
		expect(actual).toBe(expected);
	});
});
