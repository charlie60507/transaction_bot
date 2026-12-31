## Purpose

How categories look, so that one category is recognisable everywhere on the dashboard.

## Requirements



### Requirement: Category icons

Transaction rows, category lists, category grids and settings rows SHALL show an icon beside the category name. Icons MUST come from a fixed map in the page, and a category outside it gets the fallback icon.

#### Scenario: New category

- **WHEN** the owner adds 寵物, which has no icon
- **THEN** it is shown with the fallback icon

### Requirement: Stable category colours

A category SHALL have the same colour in every chart, bar and tile. A category outside the fixed map MUST get a colour derived from its name, so that it is stable across reloads.

#### Scenario: Reload

- **WHEN** the page is reloaded
- **THEN** every category keeps its colour
