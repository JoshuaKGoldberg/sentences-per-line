<h1 align="center">sentences-per-line</h1>

<p align="center">Utility functions to enforce the number of sentences per line in Markdown files. 📐</p>

<p align="center">
    <a href="https://github.com/JoshuaKGoldberg/sentences-per-line/blob/main/.github/CODE_OF_CONDUCT.md" target="_blank"><img alt="🤝 Code of Conduct: Kept" src="https://img.shields.io/badge/%F0%9F%A4%9D_code_of_conduct-kept-21bb42" /></a>
    <a href="https://github.com/JoshuaKGoldberg/sentences-per-line/blob/main/LICENSE.md" target="_blank"><img alt="📝 License: MIT" src="https://img.shields.io/badge/%F0%9F%93%9D_license-MIT-21bb42.svg" /></a>
    <a href="http://npmjs.com/package/sentences-per-line" target="_blank"><img alt="📦 npm version" src="https://img.shields.io/npm/v/sentences-per-line?color=21bb42&label=%F0%9F%93%A6%20npm" /></a>
    <img alt="💪 TypeScript: Strict" src="https://img.shields.io/badge/%F0%9F%92%AA_typescript-strict-21bb42.svg" />
</p>

## Usage

> Looking for the ESLint, Markdownlint, or Prettier plugins to enforce `sentences-per-line`?
> See [../../README.md > ## Packages](../../README.md#packages).

```shell
npm i sentences-per-line
```

### `getIndexBeforeSecondSentence`

Retrieves the first index after the period, question mark, or exclamation mark of the line's first sentence, if a second sentence follows it.
This is the driving function behind enforcing one sentence per line in the `sentences-per-line` monorepo's packages.

```ts
import { getIndexBeforeSecondSentence } from "sentences-per-line";

// undefined
getIndexBeforeSecondSentence("The only sentence.");

// 15
getIndexBeforeSecondSentence("First sentence. Second sentence.");
```

Lines that can't contain a line break, such as headings and table rows, are never reported.

```ts
// undefined
getIndexBeforeSecondSentence("| First sentence. Second sentence. | Third |");
```

It optionally takes in an array of additional words to treat as abbreviations instead of sentence endings.

```ts
// undefined
getIndexBeforeSecondSentence("Bonjour Mme. Dupont.", ["Mme."]);
```

It also optionally takes in a [BCP 47 locale tag](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl#locales_argument) describing the language the Markdown is written in.
It defaults to `"en-US"`.

```ts
// 4
getIndexBeforeSecondSentence("Foo; Bar baz", [], "el");
```

Sentence boundaries are found with [`Intl.Segmenter`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter).

### `getSentenceBoundaryIndices`

Retrieves the indices of the spaces that separate sentences in a block of text, where a line break should be inserted to put each sentence on its own line.
Unlike `getIndexBeforeSecondSentence`, it finds every boundary in the text and can ignore the punctuation of inline structures.

```ts
import { getSentenceBoundaryIndices } from "sentences-per-line";

// [15]
getSentenceBoundaryIndices("First sentence. Second sentence.");
```

It optionally takes in ranges of the text belonging to inline structures such as links, images, emphasis, and code spans.
Characters within those ranges are replaced with a placeholder before sentence segmentation, so a boundary that falls at the edge of an inline structure is still found.

```ts
// [16]
getSentenceBoundaryIndices("First ends here. [The link](#x) starts.", [
	[17, 18],
	[26, 31],
]);
```

A boundary is only reported when the next sentence starts with a capital letter, the separator is on the same line, and the preceding text does not end with a known or custom abbreviation:

```ts
// []
getSentenceBoundaryIndices(
	"Cite Xu. [Wang](#w) said.",
	[
		[9, 10],
		[14, 19],
	],
	["Xu."],
);
```

It accepts the same custom abbreviations and BCP 47 locale arguments as `getIndexBeforeSecondSentence`, after the masked ranges.

### `isSentenceContinuedOnNextLine`

Determines whether a line's last sentence is unfinished, and so continues onto the next line.
Lines that start a different Markdown block, such as headings and table rows, are never considered continued.

```ts
import { isSentenceContinuedOnNextLine } from "sentences-per-line";

// false
isSentenceContinuedOnNextLine("The only sentence.", "Another sentence.");

// true
isSentenceContinuedOnNextLine("A sentence that spans", "multiple lines.");
```

It optionally takes in an array of additional words to treat as abbreviations instead of sentence endings.

```ts
// true
isSentenceContinuedOnNextLine("Bonjour Mme.", "Dupont.", ["Mme."]);
```
