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
		// #1363: sentences ending in a number split; a sentence-initial
		// ordinal still does not.
		["It costs 3. Next sentence.", "It costs 3.\nNext sentence.\n"],
		[
			"Ship it in Week 1. What follows is the method.",
			"Ship it in Week 1.\nWhat follows is the method.\n",
		],
		[
			"1. Hold a kickoff during Week 1. Present the project.",
			"1. Hold a kickoff during Week 1.\n   Present the project.\n",
		],
		[
			"It targets Apache 2.0 now. Next sentence.",
			"It targets Apache 2.0 now.\nNext sentence.\n",
		],
		[
			"Pin version 14.14 today. Next sentence.",
			"Pin version 14.14 today.\nNext sentence.\n",
		],
		["1. First item.\n2. Second item.\n"],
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

	test("Should keep a table row intact when a cell holds a sentence ending in a number", async () => {
		const actual = await format(
			"| A | B |\n| --- | --- |\n| x | It ends in Week 1. Then more. |\n",
			{ filepath: "test.md" },
		);

		expect(
			actual.split("\n").filter((line) => line.startsWith("|")),
		).toHaveLength(3);
		expect(actual).toContain("It ends in Week 1. Then more.");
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
