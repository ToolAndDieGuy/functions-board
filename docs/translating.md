# Translating

Every word the board shows is in one table, so the board can be translated without touching its code.
[All the documentation](README.md).

## Where the words are

`custom_components/functions_board/frontend/lib/i18n.js` holds the table: `STR.en`, keyed by id. A translation is one
more table with the same ids, named like Home Assistant's language codes (`STR.de`, `STR['pt-BR']`).

- Ids a translation leaves out stay English, so a partial translation works.
- `pt-BR` falls back to `pt` before English.
- The board follows the language in your Home Assistant profile.

## Rules for a translation

- Keep the `{placeholders}` exactly as they are: `'Added {count} to {fnName}'`.
- Give counts the plural forms your language has. English has `{ one: '…', other: '…' }`; use `one`, `two`, `few`,
  `many`, `other` as your language needs (the board picks the form with the browser's own plural rules).
- Keep any HTML in a string (`<b>…</b>`) as it is.
- Write the way the English does: plain words a person uses at home, short sentences, no jargon. Home Assistant's own
  names (automation, script, helper, label, Repairs) should match what Home Assistant calls them in your language.

## Trying a translation

To try a table without editing the file, add it from the browser console on the Functions page:

```js
customElements.get('functions-board').STR.de = { automation: 'Automatisierung' };
```

The board switches to it at its next update when your profile's language is German.

## Sending one

Open a pull request on the [project](https://github.com/ToolAndDieGuy/functions-board) that adds your table to
`i18n.js`, or start a discussion if you'd like help. The project's tests check that every id used in the board has
English text; a translation doesn't have to be complete.

The integration's own setup and options text (in Home Assistant's Settings) lives in
`custom_components/functions_board/translations/`, in Home Assistant's usual format.
