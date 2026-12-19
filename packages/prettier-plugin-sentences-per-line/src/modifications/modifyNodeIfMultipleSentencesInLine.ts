import type { Root, RootContent, SentenceNode, SentenceNodeChild } from "mdast";

import {
	doesEndWithIgnoredWord,
	getSentenceBoundaryIndices,
} from "sentences-per-line";

interface ModifyNodeOptions {
	customAbbreviations?: string[];
	originalText?: string;
}

/**
 * Structural view of the mdast nodes Prettier passes to this plugin.
 * Only the fields needed to locate inline structures in the source text
 * are modeled; everything else is handled by Prettier's own printer.
 */
interface PositionedNode {
	children?: PositionedNode[];
	position?: {
		end: { offset?: number };
		start: { offset?: number };
	};
	type: string;
}

const sentenceInitialNumber = /^\s*\d+\.$/;
const textLikeNodeTypes = new Set(["sentence", "text"]);
const trailingClosingPunctuation = /[\])}"'”’*_]+$/;

/**
 * Mutates the mdast by performing a root-level structural transformation.
 *
 * This function walks the provided mdast root node and inserts custom
 * `SentenceBreak` nodes to explicitly represent sentence boundaries in the
 * tree. The mutation is performed in place and is intended to run exactly
 * once per formatting pass, prior to printing.
 */
type PositionedNodeWithPosition = PositionedNode & {
	position: { end: { offset: number }; start: { offset: number } };
};

export function modifyNodeIfMultipleSentencesInLine(
	rootNode: Root,
	options: ModifyNodeOptions = {},
) {
	const customAbbreviations = options.customAbbreviations ?? [];

	walk(rootNode, { customAbbreviations });

	if (options.originalText !== undefined) {
		insertInlineStructureBreaks(rootNode, {
			customAbbreviations,
			originalText: options.originalText,
		});
	}
}

function collectBlankRanges(node: PositionedNode, ranges: [number, number][]) {
	if (!hasPosition(node)) {
		for (const child of node.children ?? []) {
			collectBlankRanges(child, ranges);
		}

		return;
	}

	if (textLikeNodeTypes.has(node.type)) {
		return;
	}

	const { end, start } = node.position;
	const children = Array.isArray(node.children) ? node.children : [];

	if (children.length === 0) {
		ranges.push([start.offset, end.offset]);
		return;
	}

	let firstChildStart: number | undefined;
	let lastChildEnd: number | undefined;

	for (const child of children) {
		if (hasPosition(child)) {
			const childStart = child.position.start.offset;
			const childEnd = child.position.end.offset;

			if (firstChildStart === undefined || childStart < firstChildStart) {
				firstChildStart = childStart;
			}

			if (lastChildEnd === undefined || childEnd > lastChildEnd) {
				lastChildEnd = childEnd;
			}
		}

		collectBlankRanges(child, ranges);
	}

	if (firstChildStart === undefined) {
		ranges.push([start.offset, end.offset]);
		return;
	}

	if (firstChildStart > start.offset) {
		ranges.push([start.offset, firstChildStart]);
	}

	if (lastChildEnd !== undefined && end.offset > lastChildEnd) {
		ranges.push([lastChildEnd, end.offset]);
	}
}

function hasPosition(node: PositionedNode): node is PositionedNodeWithPosition {
	const startOffset = node.position?.start.offset;
	const endOffset = node.position?.end.offset;

	return (
		typeof startOffset === "number" &&
		typeof endOffset === "number" &&
		Number.isInteger(startOffset) &&
		Number.isInteger(endOffset) &&
		endOffset >= startOffset
	);
}

function insertInlineStructureBreaks(
	node: PositionedNode,
	options: { customAbbreviations: string[]; originalText: string },
) {
	if (node.type === "table" || node.type === "heading") {
		return;
	}

	if (node.type === "paragraph") {
		insertParagraphBreaks(node, options);
	}

	for (const child of node.children ?? []) {
		insertInlineStructureBreaks(child, options);
	}
}

function insertParagraphBreaks(
	node: PositionedNode,
	{
		customAbbreviations,
		originalText,
	}: { customAbbreviations: string[]; originalText: string },
) {
	const children = node.children;

	if (!Array.isArray(children) || children.length < 2 || !hasPosition(node)) {
		return;
	}

	const nodeStart = node.position.start.offset;
	const nodeEnd = node.position.end.offset;
	const raw = originalText.slice(
		Math.min(Math.max(nodeStart, 0), originalText.length),
		Math.min(Math.max(nodeEnd, 0), originalText.length),
	);

	const blankRanges: [number, number][] = [];

	for (const child of children) {
		collectBlankRanges(child, blankRanges);
	}

	const boundaryIndices = getSentenceBoundaryIndices(
		raw,
		blankRanges.map(
			([rangeStart, rangeEnd]) =>
				[rangeStart - nodeStart, rangeEnd - nodeStart] as const,
		),
		customAbbreviations,
	);

	// Insert from the end so earlier splices do not shift later indices.
	for (const spaceIndex of [...boundaryIndices].reverse()) {
		let childIndex = -1;

		for (let i = 0; i < children.length; i += 1) {
			const childStart = children[i].position?.start.offset;

			if (
				typeof childStart === "number" &&
				Number.isInteger(childStart) &&
				childStart - nodeStart < spaceIndex
			) {
				childIndex = i;
			}
		}

		if (childIndex === -1 || childIndex === children.length - 1) {
			continue;
		}

		const previous = children[childIndex];
		const next = children[childIndex + 1];

		if (
			previous.type === "break" ||
			previous.type === "sentenceBreak" ||
			next.type === "break" ||
			next.type === "sentenceBreak" ||
			!hasPosition(next)
		) {
			continue;
		}

		trimBoundaryWhitespace(previous, next);
		children.splice(childIndex + 1, 0, { type: "sentenceBreak" });
	}
}

function modifySentenceNode(
	sentence: SentenceNode,
	{ customAbbreviations }: { customAbbreviations: string[] },
) {
	const children = sentence.children;

	for (let i = children.length - 2; i >= 0; i--) {
		const child = children[i];

		const nextChild =
			children[i + 1].type === "whitespace"
				? children.at(i + 2)
				: children[i + 1];
		const nextStartsWithCapital =
			nextChild?.type === "word" && /^[A-Z]/.test(nextChild.value);

		if (child.type !== "word" || !nextStartsWithCapital) {
			continue;
		}

		const value = child.value.replace(trailingClosingPunctuation, "");

		if (
			(value.endsWith(".") || value.endsWith("!") || value.endsWith("?")) &&
			// Skip a sentence-initial number, e.g. the "1." of "## 1. List."
			// or an inline enumeration at the very start of a sentence.
			// List markers in list items are structural and never reach the
			// word stream, so a number anywhere else - such as the "1." of
			// "Week 1." - is a genuine sentence end that should split.
			!(i === 0 && sentenceInitialNumber.test(value)) &&
			!doesEndWithIgnoredWord(value, customAbbreviations)
		) {
			// Remove following whitespace to avoid double breaks / extra indent
			if (children[i + 1].type === "whitespace") {
				children.splice(i + 1, 1);
			}

			// Insert structural break
			children.splice(i + 1, 0, { type: "sentenceBreak" });
		}
	}
}

function trimBoundaryWhitespace(
	previous: PositionedNode,
	next: PositionedNode,
) {
	if (previous.type === "sentence" && Array.isArray(previous.children)) {
		while (
			previous.children.length > 0 &&
			previous.children[previous.children.length - 1].type === "whitespace"
		) {
			previous.children.pop();
		}
	}

	if (next.type === "sentence" && Array.isArray(next.children)) {
		while (next.children.length > 0 && next.children[0].type === "whitespace") {
			next.children.shift();
		}
	}
}

function walk(
	node: Root | RootContent | SentenceNodeChild,
	{ customAbbreviations }: { customAbbreviations: string[] },
) {
	// Tables must keep every row on one physical line, and ATX headings end
	// at the end of their source line, so splitting inside either would
	// change the document structure.
	if (node.type === "table" || node.type === "heading") {
		return;
	}

	if ("children" in node && Array.isArray(node.children)) {
		for (const child of node.children) {
			if (child.type === "sentence") {
				modifySentenceNode(child, { customAbbreviations });
			} else {
				walk(child, { customAbbreviations });
			}
		}
	}
}
