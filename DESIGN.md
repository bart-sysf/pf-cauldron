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

<!-- impeccable:design-map -->
Name: Cauldron
Colors: ink #1c2925, muted #50665c, favorite #8a6a12, ground #edf3ed, paper #fdfefa, spruce #153a30, deep #112c24, green #236352, selected #deefe3, line #d3dfd5, field-line #849b8e, error #8b3528, error-ground #fbefe8, error-deep #67291f (+30 more in the frontmatter)
Fonts: Bitter Variable (display, display-compact, subheading, minor-heading, wordmark, wordmark-compact, character-name); system-ui (body, lead, small, label, stat, compact)
Spacing: group 1rem, column 1.5rem, section 1.75rem
Radius: small 0.2rem, control 0.375rem, button 0.4rem, card 0.5rem, sheet 0.875rem, pill 999px
Full: .impeccable/design-full.md (read a section when you need its detail)
