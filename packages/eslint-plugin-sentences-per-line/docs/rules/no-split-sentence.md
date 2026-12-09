# sentences-per-line/no-split-sentence

📝 Disallow Markdown prose sentences that continue across physical source lines.

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->

This rule complements [`one`](one.md): where `one` splits lines that contain multiple sentences, this rule joins prose sentences that are wrapped across multiple physical lines.

It is not enabled in the `recommended` config, because many projects intentionally wrap prose.
Enable it explicitly if you want every prose sentence to start and end on a single source line:

```js
export default [
	{
		rules: {
			"sentences-per-line/no-split-sentence": "error",
		},
	},
];
```

## Examples

Example of **incorrect** code for this rule:

<!-- prettier-ignore-start -->

```md
The deployment finished early
and the queue drained cleanly.
```

<!-- prettier-ignore-end -->

Example of **correct** code for this rule:

```md
The deployment finished early and the queue drained cleanly.
```

## Detection boundary

Paragraphs whose direct AST parent is the document root, a block quote, or a list item are eligible.
Headings, front matter, fenced code, indented code, tables, HTML blocks, and paragraphs inside other containers never produce reports.
Inside an eligible paragraph the rule scans the paragraph's raw source lines, so boundaries adjacent to or inside inline links, code spans, and emphasis are detected as well.
When a wrapped sentence inside a list item or block quote is joined, the continuation line's container prefix (list indent or blockquote markers) is removed along with the newline, and the text joins onto the previous line, which keeps its own prefix.

A boundary is reported when the earlier line does not end with confident sentence-terminal punctuation.
Digit periods such as version numbers count as sentence ends and are never reported.
So do sentence ends in a single letter, such as the measurement unit in `219.7 s.` — an initialism needs at least two letter-period groups, as in `U.S.`.
Whitelisted abbreviations such as `Dr.` and initialisms such as `U.S.` still report as continuations.
Hard breaks made by trailing backslashes or two spaces remain excluded and are never reported.

When this rule is combined with [`one`](one.md), the abbreviations above must also be given to `one` through its `additionalAbbreviations` option.
Otherwise the rules disagree on lines such as `The memo cites Dr. Wu and the appendix.` — this rule joins the wrap, `one` splits after `Dr.` — and ESLint reports circular fixes.

## Safe-fix boundary

The autofix joins an offending boundary by replacing the newline and surrounding padding with a single space, which preserves rendered Markdown meaning.
A boundary stays unfixed while still reporting when its tail ends with a hyphen, because hyphenated wraps need word-specific repair, or when either edge contains a pipe character, because pipe fragments usually belong to damaged table rows that need structural review rather than mechanical joins.

This rule has no options.
