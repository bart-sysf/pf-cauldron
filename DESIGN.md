---
name: FeatForge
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
  small:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  compact:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  control: "0.375rem"
  button: "0.4rem"
  sheet: "0.875rem"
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

# Design System for FeatForge

## Overview

The dashboard is the working character sheet and the landing view for saved characters. Addressable section editors share one draft, and a skippable wizard guides first-time creation. The sheet connects derived results and unresolved actions to the controls that determine them.

## Colors

Spruce covers the header and character name on the sheet. Celadon separates the page ground from the paper surfaces. Green marks the primary action, focus, selected controls and completion. Rust marks validation and save conflicts.

## Typography

Bitter identifies the app and sheet headings. The system sans-serif carries controls, tables and supporting text. Tabular numerals align changing scores and statistics.

## Layout

The sheet groups identity, unequipped statistics, ability breakdowns, race and class features, skills, languages and feats in the main column. Heading links open the editors, including empty sections. Longer skill totals disclose on demand. The adjacent action column keeps completion, save feedback, navigation and unresolved choices together. At 61rem and below this column follows the content. A jump link reaches it and a return link restores focus to the working control when available.

The wizard shows the current step above the form and places Previous, Next, Finish and Return to dashboard in the action column. Standalone editing offers the same save and dashboard controls. Resume creation opens the saved checkpoint or the earliest unresolved step after Finish. Navigation focuses the heading or the correction control.

## Elevation & Depth

Borders separate the form, sheet and inputs from their backgrounds. Horizontal rules divide sections and table rows.

## Shapes

Use the smaller radii for native controls and buttons. Reserve the sheet radius for the main form and summary surfaces.

## Components

Primary actions advance creation or resume its checkpoint. Native links navigate between the dashboard and section editors. Secondary buttons support saving retries and cancellation. Native selects choose race, class, alignment and the target grant. Optional appearance fields accept plain text. Ability controls identify the generation method and distinguish base, adjustment, final and modifier values. Point buy shows spent and remaining points. Roll and manual methods show assigned counts. Replacing scores through method changes or rerolls requires an explicit decision with cancellation. A compact category index opens the relevant choice workspace. Eligible results appear first, with Show all and name search scoped to the workspace. Automatic grants use separate text. The dashboard lists pending actions and retained conflicts with links to the controls that resolve them.

## Choice lists

Feats shows the open general and combat-only allowances together. One available list combines feats across those slots. Double-click or use Select to add an eligible feat. A combat feat fills an open combat-only slot first, then uses an open general slot. The inspector shows the planned slot and selected feats keep their slot labels. Clear a selected feat to free its slot.

Feats and other repeatable choices offer separate available and selected lists with an inspector. The available and selected lists sit in the main column. A single inspector sits in the shared action column and follows the lists when the layout stacks. Click a row to inspect its rules and source. A selected row opens the same inspector and has a Clear action. Single choices keep their continuous panel.

The active list starts with twenty results and has a next-results action. Show all includes entries blocked by a prerequisite or the remaining slots. Celadon marks the active category, inspected option and effective selections. Rust marks retained conflicts. The inspector separates granting owner from source book. Dashboard correction links focus a selected choice’s Clear button or the relevant input. Filtering and inspection never save the character.

Skills show committed ranks, pending purchases or refunds, and the preview budget together. The shared action column holds Apply ranks and Cancel. Pending rows use the celadon selection surface.
