# Character builder

Mode: Operate

## Direction contract

**Thesis.** Treat character creation as a working sheet. Keep each control beside its mechanical consequence and keep the review within reach.

**Own-world.** Deep spruce carries the app header and the sheet's identity. Soft celadon frames a warm white working surface. Rust marks validation. Slab lettering identifies the working sheet and a compact sans-serif keeps dense controls legible.

**Story.** Open a sheet from the browser roster or start a character. Follow the six steps, review the results and use correction links to reach the relevant control.

**First viewport.** The sheet starts with its identity and working content. Editor form controls and available choices occupy the same main column. The dashboard keeps a separate column for actions and save feedback. Section editors lead with a slim sticky sheet bar (back link, location, autosave status, ⋯ menu), and the inspected choice sits in the shared column. On narrow screens content comes first and a jump link reaches the action column.

**Form.** Use semantic groups and borders to distinguish portions of the sheet. Keep the dashboard's action column in one position. Section editors have no action column for saving: the sheet bar shows autosave and the step navigation sits at the end of the form. Under 61rem it falls into the natural DOM order below the working content. The return link restores focus to the last control when possible.

## Choice and skill editing

The Feats workspace combines level, racial and class slots. Repeatable choices retain available and selected lists in the main column. A row opens its requirements, effects, granting owner and source in the shared inspector. Double-click adds an eligible option under the same rules as Select. Keyboard inspection focuses the detail heading and the return control leads back to the option. A correction link focuses the relevant input, search field or Clear button.

Choice groups with at most twenty options per slot (racial adjustment, favored class benefit, bonus languages, class features) use click-to-apply tiles: radio tiles for one pick, checkbox tiles otherwise, with an info button only where an option has details. A single-slot group shows its tiles directly. Class features keep stacked targets with a `picked / allowed` count, one target open at a time. Larger lists and feats keep the list, inspector and Select confirmation. Dropdowns are combobox pop-ups with fuzzy search and highlighted matches. Eligible-first browsing, Show all, fuzzy name search and twenty-result disclosure share one vocabulary. Selected entries span the category’s targets and stay outside its filters. Automatic grants remain separate. The dashboard’s open actions show retained conflicts first.

Skills are checkbox tiles: ungrouped skills first, then Craft, Knowledge, Perform and Profession groups. Each click buys or refunds a rank and saves at once, with no pending state. The budget line shows ranks used, the budget and ranks remaining. A one-line Known languages summary replaces the Languages step list when no bonus language is available.
