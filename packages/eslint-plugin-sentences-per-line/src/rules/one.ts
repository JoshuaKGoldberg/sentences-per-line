import type { Paragraph, Text } from "mdast";

import { MarkdownRuleDefinition } from "@eslint/markdown";
import { getIndexBeforeSecondSentence } from "sentences-per-line";

export interface OneOptions {
	additionalAbbreviations?: string[];
	locale?: string;
}

const listMarkerPattern = /^(?:[-*+]|\d{1,9}[.)])[ \t]+/;

function getLineStart(text: string, offset: number) {
	return text.slice(0, offset).lastIndexOf("\n") + 1;
}

/**
 * @returns The prefix a new line needs to stay inside the same Markdown
 * containers as the physical line starting at `lineStart`. Blockquote
 * markers are kept verbatim. A list marker cannot be repeated (that would
 * start a new item), so it becomes spaces up to the content column:
 * "- Foo." continues as "  Bar.", "10. Foo." as "    Bar.", and
 * "> - Foo." as ">   Bar.". Indented continuation lines keep their indent
 * verbatim.
 */
function getLineContinuationPrefix(text: string, lineStart: number) {
	let containerEnd = lineStart;
	let cursor = lineStart;

	for (;;) {
		let probe = cursor;

		while (text[probe] === " " || text[probe] === "\t") {
			probe += 1;
		}

		if (text[probe] !== ">") {
			break;
		}

		probe += 1;

		if (text[probe] === " " || text[probe] === "\t") {
			probe += 1;
		}

		containerEnd = probe;
		cursor = probe;
	}

	let contentStart = containerEnd;

	while (text[contentStart] === " " || text[contentStart] === "\t") {
		contentStart += 1;
	}

	const marker = listMarkerPattern.exec(text.slice(contentStart));

	if (marker) {
		const contentIndent = contentStart + marker[0].length - containerEnd;

		return text.slice(lineStart, containerEnd) + " ".repeat(contentIndent);
	}

	return text.slice(lineStart, contentStart);
}

/**
 * @returns The prefix for a line created by splitting at `spaceStart`. This
 * mirrors the container prefix of the physical line containing the split,
 * falling back to the paragraph's first line for lazy continuation lines
 * that carry no prefix of their own, so created lines stay at the list
 * content indent or behind the blockquote marker instead of dropping to
 * column zero.
 */
function getSplitPrefix(text: string, node: Paragraph, spaceStart: number) {
	const prefix = getLineContinuationPrefix(
		text,
		getLineStart(text, spaceStart),
	);

	if (prefix !== "") {
		return prefix;
	}

	const nodeStart = node.position?.start.offset;

	if (typeof nodeStart === "number") {
		return getLineContinuationPrefix(text, getLineStart(text, nodeStart));
	}

	return "";
}

export const one: MarkdownRuleDefinition<{
	MessageIds: "multiple";
	RuleOptions: [OneOptions?];
}> = {
	create(context) {
		const additionalAbbreviations =
			context.options[0]?.additionalAbbreviations ?? [];
		const locale = context.options[0]?.locale;

		function checkTextNode(paragraph: Paragraph, node: Text) {
			const index = getIndexBeforeSecondSentence(
				context.sourceCode.getText(node),
				additionalAbbreviations,
				locale,
			);
			if (!index) {
				return;
			}

			// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
			const spaceStart = node.position!.start.offset! + index;
			const prefix = getSplitPrefix(
				context.sourceCode.text,
				paragraph,
				spaceStart,
			);

			context.report({
				fix(fixer) {
					return fixer.replaceTextRange(
						[spaceStart, spaceStart + 1],
						`\n${prefix}`,
					);
				},
				loc: {
					end: context.sourceCode.getLocFromIndex(spaceStart + 1),
					start: context.sourceCode.getLocFromIndex(spaceStart),
				},
				messageId: "multiple",
			});
		}

		return {
			paragraph(node: Paragraph) {
				for (const child of node.children) {
					if (child.type === "text") {
						checkTextNode(node, child);
					}
				}
			},
		};
	},
	meta: {
		docs: {
			description: "Limits Markdown sentences to one per line.",
		},
		fixable: "code",
		messages: {
			multiple: "Each sentence should be on its own line.",
		},
		schema: [
			{
				additionalProperties: false,
				properties: {
					additionalAbbreviations: {
						description:
							"Additional abbreviations to ignore when determining sentence boundaries.",
						items: { type: "string" },
						type: "array",
					},
					locale: {
						description:
							"BCP 47 locale tag to use when detecting sentence boundaries.",
						minLength: 1,
						type: "string",
					},
				},
				type: "object",
			},
		],
		type: "problem",
	},
};
