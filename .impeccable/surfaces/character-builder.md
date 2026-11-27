# Character builder

Mode: Operate

## Direction contract

**Thesis.** Treat character creation as a working sheet. Keep each control beside its mechanical consequence and keep the review within reach.

**Own-world.** Deep spruce carries the app header and the sheet's identity. Soft celadon frames a warm white working surface. Rust marks validation. Slab lettering identifies the working sheet and a compact sans-serif keeps dense controls legible.

**Story.** Open a sheet from the browser roster or start a character. Follow the six steps, review the results and use correction links to reach the relevant control. The roster links to the guide at /guide/.

**First viewport.** Every character view shares one frame: a green header (the Cauldron brand link, the character's name and identity line, save status and the ⋯ menu) over one white navigation bar. The bar shows the Dashboard, At the table, Spells (casters only), Shop, Inventory and Craft tabs, or in section editors a back link and the location. The dashboard starts with grouped statistics. Editor form controls and available choices occupy the same main column. The dashboard keeps a separate column for the primary action, the status line and every open action grouped by section. The inspected choice sits in the shared column. On narrow screens content comes first and a jump link reaches the action column.

**Form.** Use semantic groups and borders to distinguish portions of the sheet. Keep the dashboard's action column in one position. Section editors have no action column: the header shows autosave and the step navigation sits at the end of the form. Under 61rem it falls into the natural DOM order below the working content. The return link restores focus to the last control when possible.

## Choice and skill editing

The Feats workspace combines level, racial and class slots. Repeatable choices retain available and selected lists in the main column. A row opens its requirements, effects, granting owner and source in the shared inspector. Double-click adds an eligible option under the same rules as Select. Keyboard inspection focuses the detail heading and the return control leads back to the option. A correction link focuses the relevant input, search field or Clear button.

Choice groups with at most twenty options per slot (racial adjustment, favored class benefit, bonus languages, class features) use click-to-apply tiles: radio tiles for one pick, checkbox tiles otherwise, with an info button only where an option has details. A single-slot group shows its tiles directly. Class features keep stacked targets with a `picked / allowed` count, one target open at a time. Larger lists and feats keep the list, inspector and Select confirmation. Dropdowns are combobox pop-ups with fuzzy search and highlighted matches. Eligible-first browsing, Show all, fuzzy name search and twenty-result disclosure share one vocabulary. Selected entries span the category’s targets and stay outside its filters. Automatic grants remain separate. The dashboard’s open actions show retained conflicts first.

Skills are checkbox tiles: ungrouped skills first, then Craft, Knowledge, Perform and Profession groups. Each click buys or refunds a rank and saves at once, with no pending state. The budget line shows ranks used, the budget and ranks remaining. A one-line Known languages summary replaces the Languages step list when no bonus language is available.

## At the table

A phone-first play sheet at `/table/?character=<id>` with a Roleplay | Combat switch. Combat shows attacks, options, special attacks, spells, defense, saves, movement and quick items, with encounters and rounds. The only build change is Draw, which equips a carried weapon. A Settings page (`/settings/`, from the ⋯ menu) holds per-character house rules, the option tap mode and the Track turns and rounds switch. Session state (damage, nonlethal, temporary HP, conditions and buffs, custom modifiers, uses spent, slots used, prepared spells cast, notes) lives on the character and flows through the same effect engine as the Dashboard, so the Dashboard shows the numbers too. See DESIGN.md, At the table.

## Dark mode

Every page follows `prefers-color-scheme` unless the character header's Appearance control stores a choice. Surfaces are neutral grey, green is the only accent, and rust and blue keep their meaning. No rule may use a literal colour.

## Shop and inventory

The Shop has items on the left and, on the right, gold (Loot and Allow debt switches, Sell at Half, Full or Custom %) and every owned item with a Sell button. The Inventory has Carried and Stored lists with the transaction log on the left and what is equipped on the right: hands, body, worn items and one group per equipped container. Containers show their volume as guide text; only the saddlebags capacity is enforced.

## Effects

Feats and items use the same effect vocabulary as features. Two kinds are specific to them: a feature modifier adds uses, a DC, a value or a note to named features, and an extra choice adds picks to a choice grant. The dashboard shows the adjusted numbers with an Includes line naming each source.
