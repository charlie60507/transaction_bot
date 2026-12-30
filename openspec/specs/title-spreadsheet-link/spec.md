## Purpose

The way from the dashboard to the underlying Google Sheet.

## Requirements

### Requirement: Spreadsheet icon beside the title

The header SHALL show a spreadsheet icon directly right of the title. It MUST be a real link that opens in a new tab, so that the dashboard stays open and modified clicks work.

#### Scenario: Open the spreadsheet

- **WHEN** the owner clicks the icon
- **THEN** the spreadsheet opens in a new tab and the dashboard stays where it was

#### Scenario: Accessible name

- **WHEN** a screen reader reaches the icon
- **THEN** it announces "Open spreadsheet"

### Requirement: Link built from the configured spreadsheet id

The link SHALL be built by the server from `CFG.SPREADSHEET_ID` and injected into the page. The page MUST NOT hard-code a spreadsheet URL or a tab id.

#### Scenario: Id lives in one place

- **WHEN** the configured spreadsheet id changes
- **THEN** the link follows with no change to the page
