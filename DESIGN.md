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

The builder is a working character sheet. The editor groups familiar controls around choices. The sheet puts the results close at hand while leaving full review one action away.

## Colors

Spruce covers the header and character name on the sheet. Celadon separates the page ground from the paper surfaces. Green marks the primary action, focus, selected controls and completion. Rust marks errors and confirmed replacement.

## Typography

Bitter identifies the app and sheet headings. The system sans-serif carries controls, tables and supporting text. Tabular numerals align changing scores and statistics.

## Layout

The desktop editor pairs one continuous form with a sticky sheet. At 52rem the gaps narrow. At 42rem the form takes the full width and the Review character action opens the same statistics in a single-column view.

## Elevation & Depth

Borders separate the form, sheet and inputs from their backgrounds. Horizontal rules divide sections and table rows.

## Shapes

Use the smaller radii for native controls and buttons. Reserve the sheet radius for the main form and summary surfaces.

## Components

Primary buttons move between editing and review. Secondary buttons support saving retries and cancellation. Native selects choose identity and the target grant. A compact category index opens one shared choice panel. Eligible results appear first; Show all and name search stay scoped to that category. Compact inspect rows reveal rules and source attribution before Select. Selected choices and retained conflicts remain above filtered results, with a Clear action. Automatic grants use separate text and never appear as picks. The sheet uses a divided statistics grid and a textual completion state.

## Choice lists

Category navigation stays above the detail panel at every width. One target list is mounted at a time, with twenty results initially and an explicit next-results action. Celadon marks the active category, inspected option and effective selections; rust marks retained conflicts. The inspected option separates granting owner from source book. Review repeats evaluated choices and directs correction links to a selected choice’s Clear button or the target heading. Filtering and inspection never save the character.
