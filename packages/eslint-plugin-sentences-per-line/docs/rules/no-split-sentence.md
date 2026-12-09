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

Only paragraphs whose direct AST parent is the document root are eligible.
Headings, front matter, fenced code, indented code, tables, block quotes, HTML blocks, and list items never produce reports because they are different node types or live inside other containers.
Inside an eligible paragraph the rule scans the paragraph's raw source lines, so boundaries adjacent to or inside inline links, code spans, and emphasis are detected as well.

A boundary is reported when the earlier line does not end with confident sentence-terminal punctuation.
Digit periods such as version numbers count as sentence ends and are never reported.
Whitelisted abbreviations such as `Dr.` and initialisms such as `U.S.` still report as continuations.
Hard breaks made by trailing backslashes or two spaces remain excluded and are never reported.

## Safe-fix boundary

The autofix joins an offending boundary by replacing the newline and surrounding padding with a single space, which preserves rendered Markdown meaning.
A boundary stays unfixed while still reporting when its tail ends with a hyphen, because hyphenated wraps need word-specific repair, or when either edge contains a pipe character, because pipe fragments usually belong to damaged table rows that need structural review rather than mechanical joins.

This rule has no options.
