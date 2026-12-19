# Screen and widget property coverage

- **Related:** #81, #96

The inspector must cover the current screen, region, widget and instance schema.
Keep the existing editor, project edit transaction, source history and form-factor
canvas. Screen form-factor selection needs its authored value separately from the
computed set; an absent selection follows its platforms. Region state visibility,
interactions and transition tokens must be editable where the schema permits them.
Navigation item arrays retain their interactions and transitions. Widget definitions
must retain their interactions, while screen-specific state visibility belongs to
screen regions and instances.

A widget instance combines a definition with authored overrides. The core model
exposes the explicit instance requirements, status, note, width, position,
state visibility and interactions separately. The rendered model continues to
include effective values from the definition. Copying a shared layout to a
form-factor variant retains its region IDs, authored instance fields, interactions,
link parameters and transition tokens. It must leave inherited properties unset
so later definition edits still propagate. The inspector shows inheritance with
clear/reset controls and validates every proposed edit through the existing core.

| Schema fields | Authoring surface |
| --- | --- |
| Screen title, area, purpose, presentation, status, platforms, formFactors, states, files, screenshots, platformNote, comp, fidelity, fidelityNote | Existing screen form and More screen properties, with formFactors added |
| Screen layout and layouts | Existing canvas/tree, form-factor tabs and create/reset controls |
| Widget title, purpose, tokens, layout | Existing definition form, canvas and tree |
| Region name, kind, label, to, params, requires, status, platformNote, width, columns, position, align, justify, padding, gap, style | Existing region controls |
| Region in, on, transition | State, interactions and transition fields in More region properties |
| Region children, item, empty, items | Existing tree and structured controls, retaining authored motion fields |
| Instance region, widget, requires, status, platformNote, in, on, width, position, set | Existing instance form with authored values, inheritance controls and interactions |
