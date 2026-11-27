---
name: Cauldron
description: A working character sheet for Pathfinder First Edition characters
colors:
  ink: "#1c2925"
  muted: "#50665c"
  favorite: "#8a6a12"
  ground: "#edf3ed"
  paper: "#fdfefa"
  spruce: "#153a30"
  deep: "#112c24"
  green: "#236352"
  selected: "#deefe3"
  line: "#d3dfd5"
  field-line: "#849b8e"
  error: "#8b3528"
  error-ground: "#fbefe8"
  error-deep: "#67291f"
  error-line: "#d8b6a8"
  selection: "#c4e9d3"
  on-spruce: "#d2e6d9"
  on-spruce-muted: "#7b9c8c"
  on-spruce-ok: "#7bd3a5"
  on-spruce-error: "#ffd2c6"
  on-spruce-error-dot: "#ff9d84"
  heading: "#153a30"
  buff: "#1f5a7a"
  buff-ground: "#e6f0f5"
  buff-line: "#a9c6d6"
  nonlethal: "#b99a4a"
  field-bg: "#ffffff"
  on-green: "#ffffff"
  dark-ink: "#e3e7e5"
  dark-muted: "#a2aba7"
  dark-ground: "#111413"
  dark-paper: "#1a1e1d"
  dark-deep: "#2a302e"
  dark-green: "#5fc29c"
  dark-selected: "#22302a"
  dark-line: "#2d3331"
  dark-field-line: "#5b6461"
  dark-error: "#f2a896"
  dark-error-ground: "#2e1f1b"
  dark-buff: "#8fc6e4"
  dark-buff-ground: "#172631"
  dark-bar: "#181c1b"
  dark-on-bar: "#d5dcd8"
  dark-on-green: "#0b1a15"
typography:
  display:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "2.75rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  display-compact:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.1
  subheading:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: 1.3
  minor-heading:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.3
  wordmark:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "1.55rem"
    fontWeight: 700
    lineHeight: 1.2
  wordmark-compact:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "1.1rem"
    fontWeight: 700
    lineHeight: 1.2
  lead:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
  stat:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
  character-name:
    fontFamily: "Bitter Variable, Georgia, serif"
    fontSize: "1.35rem"
    fontWeight: 700
    lineHeight: 1.2
  compact:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  small: "0.2rem"
  control: "0.375rem"
  button: "0.4rem"
  card: "0.5rem"
  sheet: "0.875rem"
  pill: "999px"
spacing:
  group: "1rem"
  column: "1.5rem"
  section: "1.75rem"
components:
  button-primary:
    backgroundColor: "{colors.green}"
    textColor: "#ffffff"
    rounded: "{rounded.button}"
    padding: "0.5rem 0.875rem"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.spruce}"
    rounded: "{rounded.button}"
    padding: "0.5rem 0.875rem"
  text-input:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.45rem 0.625rem"
  sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
---

# Design System for Cauldron

## Overview

The dashboard is the working character sheet and the landing view for saved characters. Addressable section editors share one draft, and a skippable wizard guides first-time creation. The sheet connects derived results and unresolved actions to the controls that determine them.

## Colors

Spruce covers the header and character name on the sheet. Celadon separates the page ground from the paper surfaces. Green marks the primary action, focus, selected controls and completion. Rust marks validation and save conflicts, with a deeper rust for hover and a pale rust border around destructive confirmations. Text selection uses a stronger celadon than selected controls.

Every colour is a token on `:root`; no rule uses a literal. The same names carry a dark set under `prefers-color-scheme: dark` (unless the page says `data-theme="light"`) and under `data-theme="dark"`. Dark mode uses neutral grey surfaces: ground `#111413`, paper `#1a1e1d`, ink `#e3e7e5`. Green is the only accent (`#5fc29c`): the primary button, focus, the current tab, meters and slot pips. The header becomes `--bar` (`#181c1b`) with `--on-bar` text; `--spruce` turns light and headings use `--heading`. Rust conditions and blue buffs (`--buff`, `--buff-ground`, `--buff-line`) keep their meaning in both themes. `--nl` (nonlethal, `#b99a4a` light, `#c9a95a` dark) colours only the hit point bar, because it falls under 4.5:1 as light text; the "Nonlethal N" label uses `--favorite`. All text meets 4.5:1 and large text 3:1 in both themes.

The pre-paint script (`ThemeScript.astro`, `<script is:inline>`) sets `data-theme` from `localStorage['cauldron:theme']` before first paint, so no wrong-theme flash. The character header's ⋯ menu has **Appearance**, a three-button segmented control (System, Light, Dark with `aria-pressed`) above Delete. Light and Dark store the key; System removes it. `theme-color` has one meta per scheme.

## Typography

Bitter identifies the app and sheet headings. Page titles drop to the compact display size on phones, and the wordmark shrinks in the character header there. The system sans-serif carries controls, tables and supporting text. Tabular numerals align changing scores and statistics.

## Layout

The sheet groups identity, statistics, ability breakdowns, race and class features, skills, languages and feats in the main column. Heading links open the editors, including empty sections. Longer skill totals disclose on demand. The dashboard's adjacent action column keeps completion, save feedback, navigation and unresolved choices together. At 61rem and below this column follows the content. A jump link reaches it and a return link restores focus to the working control when available. On wide screens the Statistics card sits in the right column, directly under the character actions, and the actions card no longer sticks; on phones Statistics stays the first card.

Every character view sits under one green header and one white navigation bar. The header holds the Cauldron brand link, a divider, the character name with an identity line (race, class levels, alignment, deity), a quiet outlined **Preview** pill next to the brand link (in `--on-bar` on the bar, in every header and the home wordmark), the save status and a ⋯ menu with Delete. With sync on, the header shows Synced or Syncing… in place of Saved; Saving… and the save errors always show, and Saved stays with Sync offline, Sync conflict and Sync unavailable. Saving is automatic: Retry or Reload appears only when saving fails or conflicts. The bar shows the Dashboard, At the table, Spells (only when the character can cast), Shop and Inventory tabs with a 3px green underline on the current one, or in section editors a back link and the location (with the step number while creating). The wizard puts Previous and Next at the end of the form. Level up keeps its own sticky bar with the level change, a Ready status or a Still needed list of links to the controls that block it, and Apply level, repeated at the end of the form. Earlier open actions never block a level; one neutral note counts them and a Show button reveals the list. Its right-hand column holds the live level preview and the inspector. The primary action reads Continue creation while creation is unfinished and actions are open, then Fix N open actions, then Level up. Navigation focuses the heading or the correction control. The ⋯ menu lists Appearance, then full-width rows with an icon and a label (Settings, Export character), a divider and Delete this character in rust. Rows are 2.75rem tall with no underline, and hover and keyboard focus use the selected ground (the rust ground for Delete). The character actions open with a Before you play group (prepare spells, empty inventory) that never counts as an open action.

The shop, inventory and spells use a main column and a 21rem side column that stack under 52rem.

## Elevation & Depth

Borders separate the form, sheet and inputs from their backgrounds. Horizontal rules divide sections and table rows.

## Shapes

Use the small radius for checkbox marks and highlighted matches, and the control and button radii for native controls, options, tags and buttons. Cards, notices and confirmations use the card radius. Reserve the sheet radius for the main form and summary surfaces.

## Components

Primary actions advance creation or resume its checkpoint. Native links navigate between the dashboard and section editors. Secondary buttons support cancellation. Dropdowns are combobox pop-ups with the search field inside the popup. They match anywhere in the name with fuzzy matching, highlight the matched letters and keep keyboard control, and a status line counts the matches. They choose race, class, alignment and deity. Optional appearance fields accept plain text. Ability controls identify the generation method and distinguish base, adjustment, final and modifier values. Point buy shows spent and remaining points. Roll and manual methods show assigned counts. Replacing scores through method changes or rerolls requires an explicit decision with cancellation. A compact category index opens the relevant choice workspace. Eligible results appear first, with Show all and fuzzy name search scoped to the workspace. Automatic grants use separate text. The dashboard lists pending actions and retained conflicts with links to the controls that resolve them.

## Flash notifications

Short confirmations appear in a stack at the bottom center of the viewport, at most three, each on the deep ground (`--deep`, text `--flash-text`, the row menu's shadow and a half-rem radius). A flash holds a message, an optional action link in `--flash-action` (Undo) and a 2.75rem close button. It dismisses itself after six seconds, and hovering or focusing it pauses the timer. The slide-in is 150 ms and is dropped for reduced motion. The region is the page's polite live region. The Shop and Inventory use it for purchases, sales, moves and undo. Errors stay inline.

## Inventory rows

Equipped rows carry one quiet icon button (`button-icon-only`, 2.75rem square, muted until hover) that unequips the item. Selling, discarding and customizing happen from Carried and Stored. Mundane gear is worn on a body slot through the Wear… select and shows under Worn with its slot label. Weapons, armor and shields the character isn't proficient with carry a Not proficient tag on every list.

## Choice lists

Class choices stack their targets as full-width headers, each with a `picked / allowed` count pill that fills green with a check when full. One target is open at a time and shows its options as visible tiles: radio tiles for single picks, checkbox tiles otherwise. A click selects or clears a tile, and a small details button opens the shared inspector. Blocked options stay hidden behind a Show unavailable toggle and explain themselves when focused. Targets with more than twelve options add a fuzzy search. A filled target hands off to the next open one. Rust outlines a retained conflict.

Feats shows the open general and combat-only allowances together. One available list combines feats across those slots. Double-click or use Select to add an eligible feat. A combat feat fills an open combat-only slot first, then uses an open general slot. The inspector shows the planned slot and selected feats keep their slot labels. Clear a selected feat to free its slot.

Feats and other repeatable choices offer separate available and selected lists with an inspector. The available and selected lists sit in the main column. A single inspector sits in the shared action column and follows the lists when the layout stacks. Click a row to inspect its rules and source. A selected row opens the same inspector and has a Clear action. Single choices keep their continuous panel.

The active list starts with twenty results and has a next-results action. Show all includes entries blocked by a prerequisite or the remaining slots. Celadon marks the active category, inspected option and effective selections. Rust marks retained conflicts. The inspector separates granting owner from source book. Dashboard correction links focus a selected choice’s Clear button or the relevant input. Filtering and inspection never save the character.

Skills show committed ranks and the remaining budget together. Each add or remove saves at once, so there is no pending state.

## Spells

The Spells tab has a main column and the shared 21rem side column. Prepared casters (cleric, druid, wizard, paladin, ranger) get a board: one section per spell level with a header (the level, a count pill such as `4 of 4 · domain ✓`, the save DC at the right) and a list of slot rows. A row is 2.75rem tall at least. Domain rows start with DOM and, for clerics, a two-way toggle of the two domains; school rows start with SCH; empty rows are dashed and say what to choose. A prepared row shows the spell name, metamagic tags in the mark colour, a note when the slot is higher than the spell and, in the error colour with a warning icon, the missing component line (such as *Missing Gold dust (25 gp)*) when the character does not carry what the spell needs. Known-spell rows show the same line. Clerics and druids can mark a regular row as a Backup: a pressed toggle in the celadon selection colour with a check. The Backup toggle and the remove button show when the row is hovered or focused, when the Backup is on, and always on touch screens. Slots are one roving-tabindex list: arrows move, Enter or Space selects, Delete removes and `b` toggles a Backup.

The picker sits in the side column as two sibling blocks: the spell list (search, filters and a list that scrolls inside its own block) and, below it, the selected spell. It names the active slot. It lists Favorites, the level, and (when the character owns a metamagic feat) With metamagic. The star is the only place `--favorite` is used (5.6:1 on paper). The Show unavailable rule from Choice lists applies to spell lists: unavailable spells stay hidden behind the switch and, when shown, stay in place in muted ink with the first reason below a ⊘ at full muted contrast, never at reduced opacity. The selected-spell block under the list holds the rules text, the metamagic checkboxes, the slot the spell would use and one action. Under 52rem the two blocks open stacked in a bottom sheet, without card borders and with a rule between them, (modal, focus trapped, Escape closes it and focus returns to the slot); Prepare stays at the bottom of the sheet with the Saved preparations and Fill empty slots buttons.

Wizards add a Spellbook view with a page meter and an Add to spellbook dialog that shows the writing cost and Spellcraft DC. Bard and sorcerer get a read-only Known spells view.

## At the table

The At the table tab is the play sheet for the non-combat part of a session. Under the heading sits a **Roleplay | Combat** segmented switch. Panels are bordered paper cards. The same pattern is used for the phone panel switches: Inventory shows **Carried | Equipped | Stored** and Shop shows **Shop | Owned** with a compact balance line beside it, only at 52rem and under; the Set uses form, Not available and the Transaction log stay visible, with the log last. Desktop shows every panel. On phones they stack in the order Status, Skills, Ability scores, Saving throws, Today, Inventory, Languages and senses, Session notes; from 52rem the main column holds Skills, Abilities, Saves, Inventory and Languages and the 21rem side column holds Status, Today and Notes.

**Status strip.** Current HP over max in the display face with tabular numerals, "Nonlethal N" and "Temp N" when present, a state tag (Dead, Dying, Disabled, Unconscious, Staggered) and an Adjust button. A bar shows green (current minus nonlethal), gold (nonlethal) and blue (temporary). On phones the strip is sticky at the top; from 52rem it is static. Below it, chips: rust for conditions, blue for buffs, green for custom modifiers (`+2 Diplomacy`), and a dashed **+ Condition or buff** chip. Activating a chip ends the effect. Adjust and the effects sheet are bottom sheets on phones and centred dialogs from 52rem, with the focus trap, Escape and focus return of the spell picker.

**Skills.** A search field, then Favorites, then All skills. Each row has a heart button (outline when off, filled `--error` when on) and one row button with the name and total; the total is rust when effects lower it and blue when they raise it, with "+9 without effects" below. Activating the row opens the breakdown: ranks, class skill, ability modifier, other contributions and each session effect by source and type, with a note when same-type bonuses don't stack. Craft and Perform show only skills with ranks or a heart and one "Other Craft (untrained)" summary row. Unusable skills say "Unavailable while Raging". From 40rem of panel width the skill lists flow into two columns, with headings and the search field across the full width.

**Abilities and saves.** Six cells with the modifier large; an affected cell is tinted rust or blue and shows "14 −2 Fatigued". Saves show the total with a parts line ("Base +3 · Dex +2 · Heroism +2"), coloured by the net change from baseline, and a Situational list.

**Today.** Rest sits in the panel header. Per-day uses are round pips (green filled available, outlined spent); rounds, minutes, points and feet use a minus and plus stepper with a meter. Spontaneous casters list slot pips per level with a Cast button per known spell; prepared casters list a checkbox per prepared spell. The Rest sheet holds four radio presets, an editable HP healed field and a What changes list; its Rest button sits in the sheet footer. Each daily row shows the name and "N of M left" on the first line and the pips on a full-width second line; spontaneous slot rows do the same.

**Inventory.** Consumables (`×N`, Use one), Uses left (N of T left, Use one) and Gear. A scroll the character can't cast shows a rust note. Use one flashes with Undo.

## Rank stepper

Skills use two round 2.75rem icon buttons (minus and plus) around the added value in tabular numerals. The minus is disabled at zero; the plus is disabled at the skill's cap or when no ranks remain. Level up shows every skill as a tile with `5 → 6 ranks · total +12`; the creation Skills step uses the same stepper with a cap of 1.

## Equipping

A carried row has one split button. The main part does the obvious thing (`Wield: Main hand`, `Wear on Neck`, `Equip`) and reads `Swap on Shoulders` when the item excludes another one (magic items in one slot, hands, armor, shields; rings only when both are taken). The arrow opens a dialog with a body figure and a list of every location: what is there now, locations the item can't use muted and skipped by the arrow keys, the suggested one selected. Ordinary worn gear keeps sharing a slot and never swaps. The figure is hidden under 40rem.

### Combat view

Combat uses the same bordered paper panels. On phones the order is Status strip, Attacks, Options, Special attacks, Spells, Defense, Saving throws, Movement and Quick items. From a 52rem container the main column holds what you do on your turn (Attacks, Options, Special attacks, Spells) and the 21rem side column holds what happens to you (strip, Defense, Saves, Movement, Quick items). The strip is sticky on phones only.

**Attacks.** In-hand weapons are cards with a green 1px border and a 1.5rem attack number; carried weapons are compact rows (min-height 2.75rem, 1rem attack in muted ink) with a Draw button. Attack and damage numbers turn blue when higher and rust when lower than the character with no effects, and a "+6, 2d6+4 without effects" line explains the change. Tapping a card opens its breakdown.

**Options.** Tiles in two columns (three from 34rem). A half-filled dot with THIS TURN, or a filled dot, a pin and KEPT ON, shows the state; a 500 ms press keeps an option on. **Strip.** The encounter row sits under the HP bar: Start encounter, or the round with End and Start my turn. Durations show after a divider inside the chip ("Bless | 8"); ongoing damage chips and reminders use the rust tint.

**Settings** (`/settings/`) is one column of bordered panels up to 40rem wide: House rules, Combat options, Shop and Appearance. Rules are On/Off switches with a selected tint when on. Shop holds Allow debt and the sell rate (Half, Full, Custom percent); the Shop page shows both in one line with a link to Settings. A missing prerequisite (no starting gold, no class or Intelligence, no race) is a rust note with 1rem below it.
