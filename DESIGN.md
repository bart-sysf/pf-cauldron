---
name: Cauldron
description: A working character sheet for the level 1 builder
colors:
  ink: "#1c2925"
  muted: "#50665c"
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

## Typography

Bitter identifies the app and sheet headings. Page titles drop to the compact display size on phones, and the wordmark shrinks in the character header there. The system sans-serif carries controls, tables and supporting text. Tabular numerals align changing scores and statistics.

## Layout

The sheet groups identity, unequipped statistics, ability breakdowns, race and class features, skills, languages and feats in the main column. Heading links open the editors, including empty sections. Longer skill totals disclose on demand. The dashboard's adjacent action column keeps completion, save feedback, navigation and unresolved choices together. At 61rem and below this column follows the content. A jump link reaches it and a return link restores focus to the working control when available.

Every character view sits under one green header and one white navigation bar. The header holds the Cauldron brand link, a divider, the character name with an identity line (race, class levels, alignment, deity), the save status and a ⋯ menu with Delete. Saving is automatic: Retry or Reload appears only when saving fails or conflicts. The bar shows the Dashboard, Shop and Inventory tabs with a 3px green underline on the current one, or in section editors a back link and the location (with the step number while creating). The wizard puts Previous and Next at the end of the form. Level up keeps its own sticky bar with the level change, a Ready or choices-needed status and Apply level, repeated at the end of the form. Its right-hand column holds the live level preview and the inspector. The primary action reads Continue creation while creation is unfinished and actions are open, then Fix N open actions, then Level up. Navigation focuses the heading or the correction control.

The shop and inventory use a main column and a 21rem side column that stack under 52rem.

## Elevation & Depth

Borders separate the form, sheet and inputs from their backgrounds. Horizontal rules divide sections and table rows.

## Shapes

Use the small radius for checkbox marks and highlighted matches, and the control and button radii for native controls, options, tags and buttons. Cards, notices and confirmations use the card radius. Reserve the sheet radius for the main form and summary surfaces.

## Components

Primary actions advance creation or resume its checkpoint. Native links navigate between the dashboard and section editors. Secondary buttons support cancellation. Dropdowns are combobox pop-ups with the search field inside the popup. They match anywhere in the name with fuzzy matching, highlight the matched letters and keep keyboard control, and a status line counts the matches. They choose race, class, alignment and deity. Optional appearance fields accept plain text. Ability controls identify the generation method and distinguish base, adjustment, final and modifier values. Point buy shows spent and remaining points. Roll and manual methods show assigned counts. Replacing scores through method changes or rerolls requires an explicit decision with cancellation. A compact category index opens the relevant choice workspace. Eligible results appear first, with Show all and fuzzy name search scoped to the workspace. Automatic grants use separate text. The dashboard lists pending actions and retained conflicts with links to the controls that resolve them.

## Flash notifications

Short confirmations appear in a stack at the bottom center of the viewport, at most three, each on the deep ground (`--deep`, text `--paper`, the row menu's shadow and a half-rem radius). A flash holds a message, an optional action link in pale green `#bfe6cf` (Undo) and a 2.75rem close button. It dismisses itself after six seconds, and hovering or focusing it pauses the timer. The slide-in is 150 ms and is dropped for reduced motion. The region is the page's polite live region. The Shop and Inventory use it for purchases, sales, moves and undo. Errors stay inline.

## Inventory rows

Equipped rows carry one quiet icon button (`button-icon-only`, 2.75rem square, muted until hover) that unequips the item. Selling, discarding and customizing happen from Carried and Stored. Mundane gear is worn on a body slot through the Wear… select and shows under Worn with its slot label. Weapons, armor and shields the character isn't proficient with carry a Not proficient tag on every list.

## Choice lists

Class choices stack their targets as full-width headers, each with a `picked / allowed` count pill that fills green with a check when full. One target is open at a time and shows its options as visible tiles: radio tiles for single picks, checkbox tiles otherwise. A click selects or clears a tile, and a small details button opens the shared inspector. Blocked options stay hidden behind a Show unavailable toggle and explain themselves when focused. Targets with more than twelve options add a fuzzy search. A filled target hands off to the next open one. Rust outlines a retained conflict.

Feats shows the open general and combat-only allowances together. One available list combines feats across those slots. Double-click or use Select to add an eligible feat. A combat feat fills an open combat-only slot first, then uses an open general slot. The inspector shows the planned slot and selected feats keep their slot labels. Clear a selected feat to free its slot.

Feats and other repeatable choices offer separate available and selected lists with an inspector. The available and selected lists sit in the main column. A single inspector sits in the shared action column and follows the lists when the layout stacks. Click a row to inspect its rules and source. A selected row opens the same inspector and has a Clear action. Single choices keep their continuous panel.

The active list starts with twenty results and has a next-results action. Show all includes entries blocked by a prerequisite or the remaining slots. Celadon marks the active category, inspected option and effective selections. Rust marks retained conflicts. The inspector separates granting owner from source book. Dashboard correction links focus a selected choice’s Clear button or the relevant input. Filtering and inspection never save the character.

Skills show committed ranks, pending purchases or refunds, and the preview budget together. The shared action column holds Apply ranks and Cancel. Pending rows use the celadon selection surface.
