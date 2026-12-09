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
const initialismPattern = /(?:^|[\s("'])(?:[A-Z]\.)+$/i;
const trailingPaddingPattern = /[ \t]+$/;
const leadingPaddingPattern = /^[ \t]+/;
const backslashHardBreakPattern = /\\$/;
const spacingHardBreakPattern = /[ \t]{2,}$/;

function isHardBreak(rawTail: string) {
	return (
		backslashHardBreakPattern.test(rawTail) ||
		spacingHardBreakPattern.test(rawTail)
	);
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
				if (parent?.type !== "root") {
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
						const trimmedHead = head.trim();

						if (trimmedTail && trimmedHead) {
							const tailEnd = base + lineStart + trimmedTail.length;
							const headLead =
								leadingPaddingPattern.exec(head)?.[0].length ?? 0;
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
