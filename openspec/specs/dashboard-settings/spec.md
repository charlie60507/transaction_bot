## Purpose

The settings surface for values that outlive one transaction: accounts, categories, projects and the baseline.

## Requirements



### Requirement: Settings live apart from transactions

A header button SHALL open settings as a sheet with the tabs 帳戶 and 類別, starting on 帳戶. The add form MUST NOT create accounts or categories.

#### Scenario: Open settings

- **WHEN** the owner presses the settings button on any page
- **THEN** the sheet opens on 帳戶

### Requirement: Accounts

帳戶 SHALL list the accounts the add form offers and let the owner add one of at most 50 characters. A name that already exists, ignoring case, MUST NOT create a second entry.

#### Scenario: Duplicate account

- **WHEN** the owner adds an existing name in another letter case
- **THEN** no entry is added and the stored spelling stays

### Requirement: Categories and their order

類別 SHALL let the owner add a category of at most 20 characters and reorder the list by dragging a handle or with the arrow keys. Each drag MUST save once, a burst of key presses saves once, and every category grid follows the saved order. 未分類 is not sortable.

#### Scenario: Drag to reorder

- **WHEN** the owner drags 交通 above 飲食
- **THEN** the order is saved once and the category grids follow it

#### Scenario: Save fails

- **WHEN** the reorder is rejected
- **THEN** the list returns to the last saved order

### Requirement: Daily or project

Each category SHALL have a 日常 / 專案 switch. Choosing 專案 MUST ask for a start month, no later than the current one, before anything is saved. Cancelling leaves the category daily, and choosing 日常 again saves at once.

#### Scenario: Cancel the month picker

- **WHEN** the owner chooses 專案 and cancels the month picker
- **THEN** the category stays 日常 and nothing is written

### Requirement: Baseline setting

The owner SHALL be able to compare daily spending with the past twelve months' median or with a monthly budget, a positive whole amount. Switching back to the median MUST keep the stored budget.

#### Scenario: Return to the budget

- **WHEN** the owner switches to the median and later back to 自訂預算
- **THEN** the earlier budget applies again

### Requirement: Quiet save state

Settings SHALL show 儲存中…, 已儲存 or 未儲存 in the sheet itself. Escape MUST act on the topmost layer first: the month picker, a drag, an open add row, then the sheet.

#### Scenario: Escape with an add row open

- **WHEN** the owner presses Escape while adding a category
- **THEN** the add row closes and settings stay open
