import type { Paragraph } from "mdast";

import { MarkdownRuleDefinition } from "@eslint/markdown";
import { doesEndWithIgnoredWord } from "sentences-per-line";

// Abbreviations whose trailing period does not end a sentence, so a line
// ending in one is a continuation onto the next line. The core
// `sentences-per-line` defaults (e.g. "etc.", "vs.") are always included
// by `doesEndWithIgnoredWord`; these extend that list with personal
// titles and other abbreviations that commonly wrap mid-sentence.
const knownAbbreviations = [
	"al.",
	"approx.",
	"cf.",
	"dr.",
	"etc.",
	"fig.",
	"inc.",
	"jr.",
	"ltd.",
	"mr.",
	"mrs.",
	"ms.",
	"mt.",
	"prof.",
	"sr.",
	"st.",
	"vs.",
];

const closingPairsPattern = /[)"'”’\]*_]+$/;
const terminalPunctuationPattern = /[.!?]$/;
const digitPeriodPattern = /\d\.$/;
// At least two letter-period groups, so that a sentence ending in a single
// letter - a measurement unit such as "219.7 s." or "5 m.", or an option
// label such as "A." - confidently ends the sentence instead of being
// mistaken for an initialism such as "U.S." and rejoined onto the next line.
const initialismPattern = /(?:^|[\s("'])(?:[A-Z]\.){2,}$/i;
const trailingPaddingPattern = /[ \t]+$/;
const backslashHardBreakPattern = /\\$/;
const spacingHardBreakPattern = /[ \t]{2,}$/;

// Paragraphs directly inside these containers hold ordinary prose lines
// whose sentences can wrap onto the next physical line just like root
// paragraphs, so they are eligible for joining. Other parents (table
// cells, headings, footnote definitions, ...) stay out of scope.
const eligibleParentTypes = new Set(["blockquote", "listItem", "root"]);

function isHardBreak(rawTail: string) {
	return (
		backslashHardBreakPattern.test(rawTail) ||
		spacingHardBreakPattern.test(rawTail)
	);
}

/**
 * @returns The index just past any container prefix at the start of a
 * continuation line: leading padding, repeated blockquote markers such as
 * "> " (including padding before them, as in a list-nested quote), and the
 * padding that follows them. List indentation is plain padding and is
 * covered by the same scan. Dropping this prefix when joining is safe
 * because the joined text lands on the previous line, which keeps its own
 * container prefix.
 */
function getHeadContentStart(head: string) {
	let index = 0;

	for (;;) {
		while (head[index] === " " || head[index] === "\t") {
			index += 1;
		}

		if (head[index] !== ">") {
			break;
		}

		index += 1;

		if (head[index] === " " || head[index] === "\t") {
			index += 1;
		}
	}

	while (head[index] === " " || head[index] === "\t") {
		index += 1;
	}

	return index;
}

/**
 * @returns Whether the line confidently ends a sentence. Parallels
 * `isSentenceContinuedOnNextLine` in the core package, but also treats
 * digit periods ("Version 2.") as sentence ends while treating known
 * abbreviations and initialisms ("Dr.", "U.S.") as continuations.
 */
function isSentenceEnded(rawTail: string) {
	if (!rawTail || isHardBreak(rawTail)) {
		return true;
	}

	const tail = rawTail.replace(trailingPaddingPattern, "");

	if (!tail) {
		return true;
	}

	const stripped = tail.replace(closingPairsPattern, "");

	if (!terminalPunctuationPattern.test(stripped)) {
		return false;
	}

	if (digitPeriodPattern.test(stripped)) {
		return true;
	}

	if (initialismPattern.test(stripped)) {
		return false;
	}

	if (doesEndWithIgnoredWord(stripped, knownAbbreviations)) {
		return false;
	}

	return true;
}

export const noSplitSentence: MarkdownRuleDefinition<{
	MessageIds: "sentenceContinues";
	RuleOptions: [];
}> = {
	create(context) {
		const { sourceCode } = context;

		return {
			paragraph(node: Paragraph, parent: undefined | { type: string }) {
				if (!parent || !eligibleParentTypes.has(parent.type)) {
					return;
				}

				const base = node.position?.start.offset;

				if (typeof base !== "number") {
					return;
				}

				const raw = sourceCode.getText(node);
				let lineStart = 0;

				for (;;) {
					const newline = raw.indexOf("\n", lineStart);

					if (newline === -1) {
						break;
					}

					const nextNewline = raw.indexOf("\n", newline + 1);
					const rawTail = raw.slice(lineStart, newline);
					const head =
						nextNewline === -1
							? raw.slice(newline + 1)
							: raw.slice(newline + 1, nextNewline);

					if (!isSentenceEnded(rawTail)) {
						const trimmedTail = rawTail.replace(trailingPaddingPattern, "");
						const headLead = getHeadContentStart(head);
						const trimmedHead = head.slice(headLead).trim();

						if (trimmedTail && trimmedHead) {
							const tailEnd = base + lineStart + trimmedTail.length;
							const headStart = base + newline + 1 + headLead;
							const fixable =
								!trimmedTail.endsWith("-") &&
								!trimmedTail.endsWith("|") &&
								!trimmedHead.startsWith("|");

							context.report({
								loc: {
									end: sourceCode.getLocFromIndex(
										Math.min(headStart, tailEnd + 1),
									),
									start: sourceCode.getLocFromIndex(tailEnd),
								},
								messageId: "sentenceContinues",
								...(fixable
									? {
											fix(fixer) {
												return fixer.replaceTextRange(
													[tailEnd, headStart],
													" ",
												);
											},
										}
									: {}),
							});
						}
					}

					lineStart = newline + 1;
				}
			},
		};
	},
	meta: {
		docs: {
			description:
				"Disallow Markdown prose sentences that continue across physical source lines.",
			recommended: false,
		},
		fixable: "whitespace",
		messages: {
			sentenceContinues:
				"Expected the sentence to end on this line, but it continues on the next physical line.",
		},
		schema: [],
		type: "layout",
	},
};
