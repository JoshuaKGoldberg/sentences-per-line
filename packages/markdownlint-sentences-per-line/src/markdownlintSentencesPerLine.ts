import type * as markdownlint from "markdownlint";

import helpers from "markdownlint-rule-helpers";
import {
	getIndexBeforeSecondSentence,
	getSentenceBoundaryIndices,
	isSentenceContinuedOnNextLine,
} from "sentences-per-line";

/** Block-level tokens whose lines can't contain prose sentences */
const skippedTokenTypes = new Set<string>([
	"codeFenced",
	"codeIndented",
	"htmlFlow",
	"mathFlow",
	"table",
]);

/**
 * Inline token types whose entire range is masked before sentence
 * segmentation: code spans, link destinations and references, images, and
 * other machine literals whose punctuation must not hide or invent a
 * sentence boundary. Other containers (links, emphasis, ...) mask only
 * their delimiters, mirroring the ESLint plugin's paragraph scan.
 */
const fullyMaskedTokenTypes = new Set<string>([
	"autolink",
	"codeText",
	"gfmFootnoteCall",
	"htmlText",
	"image",
	"literalAutolink",
	"mathText",
	"reference",
	"resource",
]);

const getSkippedLineNumbers = (
	tokens: markdownlint.MicromarkToken[],
	skipped = new Set<number>(),
) => {
	for (const token of tokens) {
		if (skippedTokenTypes.has(token.type)) {
			for (let line = token.startLine; line <= token.endLine; line += 1) {
				skipped.add(line);
			}
		} else {
			getSkippedLineNumbers(token.children, skipped);
		}
	}

	return skipped;
};

const getSingleLineSentencesLimit = (config: unknown) => {
	if (
		typeof config !== "object" ||
		config === null ||
		!("single_line_sentences" in config)
	) {
		return undefined;
	}

	const { single_line_sentences: singleLineSentences } = config;

	if (singleLineSentences === true) {
		return Infinity;
	}

	return typeof singleLineSentences === "number"
		? singleLineSentences
		: undefined;
};

const getAdditionalAbbreviations = (config: unknown): string[] => {
	if (
		typeof config !== "object" ||
		config === null ||
		!("additional_abbreviations" in config)
	) {
		return [];
	}

	const { additional_abbreviations: additionalAbbreviations } = config;

	return Array.isArray(additionalAbbreviations)
		? additionalAbbreviations.filter(
				(abbreviation): abbreviation is string =>
					typeof abbreviation === "string",
			)
		: [];
};

const getLocale = (config: unknown): string | undefined => {
	if (typeof config !== "object" || config === null || !("locale" in config)) {
		return undefined;
	}

	const { locale } = config;

	return typeof locale === "string" ? locale : undefined;
};

const collectParagraphTokens = (
	tokens: markdownlint.MicromarkToken[],
	paragraphs: markdownlint.MicromarkToken[] = [],
	insideSkippedBlock = false,
) => {
	for (const token of tokens) {
		const insideSkipped =
			insideSkippedBlock ||
			skippedTokenTypes.has(token.type) ||
			token.type.endsWith("Heading");

		if (token.type === "paragraph" && !insideSkipped) {
			paragraphs.push(token);
		}

		collectParagraphTokens(token.children, paragraphs, insideSkipped);
	}

	return paragraphs;
};

interface ParagraphLineSegment {
	columnStart: number;
	length: number;
	lineNumber: number;
	start: number;
}

/**
 * Finds sentence boundaries that fall at the seams of inline structures -
 * such as directly before a link or directly after emphasis - which the
 * per-line check cannot see. Each paragraph's raw source is re-scanned
 * with the core helper, masking the ranges spanned by inline markup
 * derived from micromark token positions. Returns, per 1-based line
 * number, the 0-based indices of the spaces at those boundaries.
 */
const getSeamSentenceBoundaries = (
	tokens: markdownlint.MicromarkToken[],
	lines: readonly string[],
	additionalAbbreviations: string[],
	locale: string | undefined,
	skippedLineNumbers: Set<number>,
) => {
	const boundariesByLine = new Map<number, number[]>();

	for (const paragraph of collectParagraphTokens(tokens)) {
		// Plain-text paragraphs are already covered by the per-line check.
		if (paragraph.children.length < 2) {
			continue;
		}

		let touchesSkippedLine = false;

		for (
			let lineNumber = paragraph.startLine;
			lineNumber <= paragraph.endLine;
			lineNumber += 1
		) {
			if (skippedLineNumbers.has(lineNumber)) {
				touchesSkippedLine = true;
				break;
			}
		}

		if (touchesSkippedLine) {
			continue;
		}

		const segments: ParagraphLineSegment[] = [];
		let text = "";

		for (
			let lineNumber = paragraph.startLine;
			lineNumber <= paragraph.endLine;
			lineNumber += 1
		) {
			const line = lines[lineNumber - 1] ?? "";
			const columnStart = Math.min(
				lineNumber === paragraph.startLine ? paragraph.startColumn - 1 : 0,
				line.length,
			);
			const columnEnd = Math.max(
				columnStart,
				Math.min(
					lineNumber === paragraph.endLine
						? paragraph.endColumn - 1
						: line.length,
					line.length,
				),
			);

			if (segments.length > 0) {
				text += "\n";
			}

			const piece = line.slice(columnStart, columnEnd);

			segments.push({
				columnStart,
				length: piece.length,
				lineNumber,
				start: text.length,
			});
			text += piece;
		}

		// If slice-based reconstruction disagrees with micromark's own
		// offsets (for example with tabs or CRLF endings), token columns
		// may not line up with the lines; fall back to the per-line check.
		if (typeof paragraph.text !== "string" || paragraph.text !== text) {
			continue;
		}

		const segmentByLine = new Map(
			segments.map((segment) => [segment.lineNumber, segment]),
		);
		const toSegmentIndex = (line: number, column: number) => {
			const segment = segmentByLine.get(line);

			return segment ? segment.start + (column - 1 - segment.columnStart) : 0;
		};

		const maskedRanges: [number, number][] = [];
		const collectMaskedRanges = (token: markdownlint.MicromarkToken) => {
			const range: [number, number] = [
				toSegmentIndex(token.startLine, token.startColumn),
				toSegmentIndex(token.endLine, token.endColumn),
			];

			if (fullyMaskedTokenTypes.has(token.type)) {
				maskedRanges.push(range);
				return;
			}

			if (token.type === "data") {
				return;
			}

			const children = token.children;

			if (children.length === 0) {
				maskedRanges.push(range);
				return;
			}

			const firstChild = children[0];
			const lastChild = children[children.length - 1];
			const firstChildStart = toSegmentIndex(
				firstChild.startLine,
				firstChild.startColumn,
			);
			const lastChildEnd = toSegmentIndex(
				lastChild.endLine,
				lastChild.endColumn,
			);

			if (firstChildStart > range[0]) {
				maskedRanges.push([range[0], firstChildStart]);
			}

			if (range[1] > lastChildEnd) {
				maskedRanges.push([lastChildEnd, range[1]]);
			}

			for (const child of children) {
				collectMaskedRanges(child);
			}
		};

		for (const child of paragraph.children) {
			collectMaskedRanges(child);
		}

		for (const boundaryIndex of getSentenceBoundaryIndices(
			text,
			maskedRanges,
			additionalAbbreviations,
			locale,
		)) {
			for (let i = segments.length - 1; i >= 0; i -= 1) {
				const segment = segments[i];

				if (
					boundaryIndex < segment.start ||
					boundaryIndex >= segment.start + segment.length
				) {
					continue;
				}

				const spaceIndex =
					segment.columnStart + (boundaryIndex - segment.start);
				const spaces = boundariesByLine.get(segment.lineNumber) ?? [];

				spaces.push(spaceIndex);
				boundariesByLine.set(segment.lineNumber, spaces);
				break;
			}
		}
	}

	return boundariesByLine;
};

const visitLine = (
	line: string,
	lineNumber: number,
	onError: markdownlint.RuleOnError,
	additionalAbbreviations: string[],
	locale: string | undefined,
) => {
	const start = getIndexBeforeSecondSentence(
		line,
		additionalAbbreviations,
		locale,
	);
	if (start) {
		helpers.addError(
			onError,
			lineNumber,
			undefined,
			line.slice(Math.max(0, start - 8), 14),
			undefined,
			{
				deleteCount: 1,
				editColumn: start + 1,
				insertText: "\n",
				lineNumber,
			},
		);

		return start;
	}

	return undefined;
};

const visitSeamBoundary = (
	line: string,
	lineNumber: number,
	onError: markdownlint.RuleOnError,
	spaceIndex: number,
) => {
	helpers.addError(
		onError,
		lineNumber,
		undefined,
		line.slice(Math.max(0, spaceIndex - 8), spaceIndex + 6),
		undefined,
		{
			deleteCount: 1,
			editColumn: spaceIndex + 1,
			insertText: "\n",
			lineNumber,
		},
	);
};

const visitLineStartingSentence = (
	lines: readonly string[],
	index: number,
	onError: markdownlint.RuleOnError,
	limit: number,
	additionalAbbreviations: string[],
	skippedLineNumbers: Set<number>,
) => {
	const isContinued = (candidate: number) =>
		!skippedLineNumbers.has(candidate + 1) &&
		!skippedLineNumbers.has(candidate + 2) &&
		isSentenceContinuedOnNextLine(
			lines[candidate],
			lines[candidate + 1],
			additionalAbbreviations,
		);

	if (!isContinued(index) || (index > 0 && isContinued(index - 1))) {
		return;
	}

	let end = index;

	while (isContinued(end)) {
		end += 1;
	}

	const sentence = lines
		.slice(index, end + 1)
		.map((line) => line.trim())
		.join(" ");

	if (sentence.length <= limit) {
		helpers.addError(
			onError,
			index + 1,
			"Sentence continues on the next line",
			lines[index].trim().slice(-10),
		);
	}
};

export const markdownlintSentencesPerLine = {
	description: "Each sentence should be on its own line",
	function: (
		params: markdownlint.RuleParams,
		onError: markdownlint.RuleOnError,
	) => {
		const additionalAbbreviations = getAdditionalAbbreviations(params.config);
		const locale = getLocale(params.config);
		const singleLineSentencesLimit = getSingleLineSentencesLimit(params.config);
		const skippedLineNumbers = getSkippedLineNumbers(
			params.parsers.micromark.tokens,
		);
		const seamBoundariesByLine = getSeamSentenceBoundaries(
			params.parsers.micromark.tokens,
			params.lines,
			additionalAbbreviations,
			locale,
			skippedLineNumbers,
		);

		for (let i = 0; i < params.lines.length; i += 1) {
			if (skippedLineNumbers.has(i + 1)) {
				continue;
			}

			const reportedSpaceIndex = visitLine(
				params.lines[i],
				i + 1,
				onError,
				additionalAbbreviations,
				locale,
			);

			for (const spaceIndex of seamBoundariesByLine.get(i + 1) ?? []) {
				if (spaceIndex !== reportedSpaceIndex) {
					visitSeamBoundary(params.lines[i], i + 1, onError, spaceIndex);
				}
			}

			if (singleLineSentencesLimit !== undefined) {
				visitLineStartingSentence(
					params.lines,
					i,
					onError,
					singleLineSentencesLimit,
					additionalAbbreviations,
					skippedLineNumbers,
				);
			}
		}
	},
	names: ["markdownlint-sentences-per-line"],
	parser: "micromark",
	tags: ["sentences"],
} satisfies markdownlint.Rule;
