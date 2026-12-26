import { doesEndWithIgnoredWord } from "./doesEndWithIgnoredWord.ts";
import {
	defaultLocale,
	getSentenceStartIndices,
} from "./getSentenceStartIndices.ts";

const placeholder = "\uE000";
const trailingClosingPunctuation = /[\])}"'”’*_]+$/;

/**
 * @returns The indices of the spaces that separate sentences in the text,
 * where a line break should be inserted to put each sentence on its own line.
 *
 * Characters within `maskedRanges` are replaced with a placeholder before
 * sentence segmentation, so punctuation inside inline structures such as
 * links, images, emphasis, and code spans does not hide a sentence boundary
 * that falls at the edge of the structure. Masked ranges use the same
 * character indices as `text`.
 *
 * A boundary is only reported when the next sentence starts with a capital
 * letter, the separator is on the same line, and the preceding text does not
 * end with a known or custom abbreviation.
 */
export function getSentenceBoundaryIndices(
	text: string,
	maskedRanges: readonly (readonly [number, number])[] = [],
	customIgnoredWords: string[] = [],
	locale: string = defaultLocale,
): number[] {
	const masked = new Uint8Array(text.length);

	for (const [rangeStart, rangeEnd] of maskedRanges) {
		const start = Math.min(Math.max(rangeStart, 0), text.length);
		const end = Math.min(Math.max(rangeEnd, start), text.length);
		masked.fill(1, start, end);
	}

	const characters = text.split("");

	for (let i = 0; i < characters.length; i += 1) {
		if (masked[i]) {
			characters[i] = placeholder;
		}
	}

	const sentenceStartIndices = [
		...getSentenceStartIndices(characters.join(""), locale),
	];
	const boundaryIndices: number[] = [];

	for (
		let segmentIndex = 1;
		segmentIndex < sentenceStartIndices.length;
		segmentIndex += 1
	) {
		const boundaryEnd = sentenceStartIndices[segmentIndex];

		let previousRealIndex = -1;

		for (let i = boundaryEnd - 1; i >= 0; i -= 1) {
			if (!masked[i] && !/\s/.test(text[i])) {
				previousRealIndex = i;
				break;
			}
		}

		if (previousRealIndex === -1) {
			continue;
		}

		let nextRealIndex = -1;

		for (let i = boundaryEnd; i < text.length; i += 1) {
			if (!masked[i] && !/\s/.test(text[i])) {
				nextRealIndex = i;
				break;
			}
		}

		if (nextRealIndex === -1 || !/^[A-Z]$/.test(text[nextRealIndex])) {
			continue;
		}

		let spaceIndex = -1;
		let separatorIsValid = true;

		for (let i = previousRealIndex + 1; i < nextRealIndex; i += 1) {
			if (masked[i]) {
				continue;
			}

			if (text[i] !== " ") {
				separatorIsValid = false;
				break;
			}

			if (spaceIndex === -1) {
				spaceIndex = i;
			}
		}

		if (!separatorIsValid || spaceIndex === -1) {
			continue;
		}

		let tail = "";

		for (let i = 0; i <= previousRealIndex; i += 1) {
			if (!masked[i]) {
				tail += text[i];
			}
		}

		if (
			doesEndWithIgnoredWord(
				tail.replace(trailingClosingPunctuation, ""),
				customIgnoredWords,
			)
		) {
			continue;
		}

		boundaryIndices.push(spaceIndex);
	}

	return boundaryIndices;
}
