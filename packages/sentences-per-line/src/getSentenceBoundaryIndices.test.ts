import { describe, expect, test } from "vitest";

import { getSentenceBoundaryIndices } from "./index.ts";

describe(getSentenceBoundaryIndices, () => {
	test.each([
		["First sentence. Second sentence.", [], [15]],
		["Only one sentence.", [], []],
		["First sentence.\nSecond sentence.", [], []],
		["He said; She said.", [], []],
		['He said "Hello." Then left.', [], [16]],
		[
			"The guest reached SSH in 219.7 s. The shell probe then passed.",
			[],
			[33],
		],
		["The guest reached SSH in 219.7 s.", [], []],
		["It finished in 110 s. A restart took place.", [], [21]],
		["It took 5 min. Then we left.", [], [14]],
		["It took 219.7. Then we left.", [], [14]],
	] as const)("%s", (text, maskedRanges, expected) => {
		expect(getSentenceBoundaryIndices(text, maskedRanges)).toEqual(expected);
	});

	test("finds a boundary before a link", () => {
		const text = "First ends here. [The link](#x) starts the next.";

		expect(
			getSentenceBoundaryIndices(text, [
				[17, 18],
				[26, 31],
			]),
		).toEqual([16]);
	});

	test("finds boundaries around emphasis, including after it", () => {
		const text = "Bold end here. **Bold end.** Next sentence follows.";

		expect(
			getSentenceBoundaryIndices(text, [
				[15, 17],
				[26, 28],
			]),
		).toEqual([14, 28]);
	});

	test("finds a boundary before an inline code span", () => {
		const text = "Passes here. `npm test` Fails hard.";

		expect(getSentenceBoundaryIndices(text, [[13, 23]])).toEqual([12]);
	});

	test("finds a boundary after a sentence inside a link label", () => {
		const text = "See [the docs.](#d) Then go.";

		expect(
			getSentenceBoundaryIndices(text, [
				[4, 5],
				[14, 19],
			]),
		).toEqual([19]);
	});

	test("finds a boundary before an image", () => {
		const text = "One sentence. ![alt](img.png) Two sentence.";

		expect(getSentenceBoundaryIndices(text, [[14, 29]])).toEqual([13]);
	});

	test("finds a boundary after a sentence that ends in a number before a link", () => {
		const text = "It costs 3. [Next](#n) sentence follows.";

		expect(
			getSentenceBoundaryIndices(text, [
				[12, 13],
				[17, 22],
			]),
		).toEqual([11]);
	});

	test("finds multiple boundaries around inline structures", () => {
		const text =
			"Alpha ends. Beta continues. [Gamma](#g) starts. Delta follows.";

		expect(
			getSentenceBoundaryIndices(text, [
				[28, 29],
				[34, 39],
			]),
		).toEqual([11, 27, 47]);
	});

	test("does not split before a lowercase link continuation", () => {
		const text = "First. [link](#x) more words.";

		expect(
			getSentenceBoundaryIndices(text, [
				[7, 8],
				[12, 17],
			]),
		).toEqual([]);
	});

	test("ignores punctuation inside a masked code span", () => {
		const text = "Use `a. Then` mode. Next sentence.";

		expect(getSentenceBoundaryIndices(text, [[4, 13]])).toEqual([19]);
	});

	test("suppresses a boundary after a custom abbreviation before a link", () => {
		const text = "Cite Xu. [Wang](#w) said.";

		expect(
			getSentenceBoundaryIndices(
				text,
				[
					[9, 10],
					[14, 19],
				],
				["Xu."],
			),
		).toEqual([]);
	});
});
