## Purpose

The spreadsheet's own entry point to the dashboard: the menu that Google Sheets shows and the dialog it opens.

## Requirements

### Requirement: Single panel entry in the spreadsheet menu

The spreadsheet SHALL add a menu named `交易工具` on open, holding exactly one item, `開啟面板`. The item MUST open a dialog with a link to the deployed Web App, because a menu handler cannot open a browser tab itself.

#### Scenario: Opening the panel from the sheet

- **WHEN** the owner clicks 交易工具 → 開啟面板
- **THEN** a dialog opens with a link to the deployed dashboard

#### Scenario: Retired entries stay gone

- **WHEN** the spreadsheet opens
- **THEN** the menu offers no 查看明細 or TAG 統計 item
