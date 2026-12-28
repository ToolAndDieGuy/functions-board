# Accessibility and the keyboard

The board works with the keyboard alone and with screen readers, in dark and light mode, and with less motion.
[All the documentation](README.md).

- [Keys](#keys)
- [Screen readers](#screen-readers)
- [Color and contrast](#color-and-contrast)
- [Contrast themes](#contrast-themes)
- [Less motion](#less-motion)
- [How it's held to this](#how-its-held-to-this)

## Keys

**Moving around the board**

| Key | Does |
|---|---|
| **Tab** | reaches the board, then the selected box's actions at the top of [its panel](board.md#the-panel) |
| **← → ↑ ↓** on a box | move to the next box: left and right follow the arrows (what it comes from, what it leads to), up and down the nearest box that way |
| **Space** on a box | select it (or clear the selection), lighting its chain and opening its panel; the focus stays on the box |
| **Enter** on a box | edit it (Home Assistant's editor, a helper's settings, or its builder) |
| **Up**, **Down**, **Home**, **End** on a row of [the list](board.md#the-list) | move between rows (nothing is selected by moving) |
| **Space** on a row | select it (or clear the selection); **Tab** then reaches its actions in the panel |
| **Enter** on a row | edit it, as on a box |
| **Enter** or **Space** on the grip of a phone's sheet | the panel takes the whole screen, or goes back to two thirds (dragging is never the only way) |
| **Enter** or **Space** on a folded section | select it and move to its bar |
| **/** | [find or do anything](board.md#finding-anything): type, **↑** and **↓** choose, **Enter** opens, **Escape** closes |
| **←**, **→** on the panel's edge | size the panel; **Enter** gives it the whole width, and takes it back |
| **1** to **6**, **0** | with a box selected: how many arrows away the highlight reaches (0 is all) |
| **Escape** | go back a step: close a menu, then a dialog (also from a field of it; one you have typed in is left first), cancel drawing an arrow, clear a selected arrow, clear a lit run, clear the selected box when the panel is its own (the panel closes with it), close the drawer, clear the selected frame, then clear the selected box |

**Undo and Redo**

| Key | Does |
|---|---|
| **Ctrl+Z** (**⌘Z**) | Undo |
| **Ctrl+Shift+Z** or **Ctrl+Y** (**⌘⇧Z**) | Redo |

**Frames** (with a frame selected)

| Key | Does |
|---|---|
| **Shift+← → ↑ ↓** | resize it |
| **← → ↑ ↓** on a focused handle | move that edge or corner |
| **Alt+← → ↑ ↓** | move the frame without what's inside it |

**Lists, menus, tabs and dialogs**

- Segmented controls move with the arrow keys; menu items are buttons, reached with **Tab**.
- Dialogs and the side drawer take focus when they open, and give it back where it was when they close.

## Screen readers

- **Each box has a spoken name** with what it is, its state, what it's connected to, whether it's outside the function
  or related, and any problems.
- Folded sections are spoken as "Section *name*, folded: 3 scripts · 1 automation".
- Buttons that show only an icon have a name; a button that's off says why.
- Messages that pop up at the bottom (toasts) are announced.
- Words only a screen reader needs (the full meaning of a mark, say) are there for it, without cluttering the screen.

## Color and contrast

- Colors pass WCAG 2.2 AA contrast in dark and light mode, following your Home Assistant theme.
- Nothing is said by color alone: arrows also differ by line (solid, dashed, dotted) and the Key names each; problems have
  icons and words; state edges come with spoken words.
- Text in a status color uses a darker shade in light mode, so it stays readable.

## Contrast themes

With a contrast theme (Windows' forced colors), backgrounds and shadows are taken away by the system. What they marked
is marked by an outline in the theme's highlight color instead: the box that's selected or lit, the row picked in the
list and in History, the lens that's on, the choice made in a switch and the tab that's open. Tags keep a border.

## Less motion

If your system asks for less motion, the board's animations stop: running boxes don't pulse, steps in the sandbox and
History don't animate along their arrows, and views don't glide.

## How it's held to this

A test suite runs on every change: axe-core (WCAG 2.2 AA) on every view in dark and light mode, with a problem on the
board; the keyboard (moving between boxes, Space, Enter, Escape, focus into and back out of dialogs and the drawer);
spoken names; less motion; and a contrast theme (what's selected is still marked). If something doesn't work with your screen reader or setup, please [open an
issue](troubleshooting.md#reporting-a-problem).
