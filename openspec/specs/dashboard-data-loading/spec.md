## Purpose

Getting a usable dashboard on screen quickly without ever showing a number computed from only part of its rows.

## Requirements

### Requirement: Recent months first

The page SHALL first load the transactions of the recent 13 months with the settings, render, then fetch the older rows once in the background.

#### Scenario: Opening the dashboard

- **WHEN** the sheet holds six years of rows
- **THEN** the current month is usable before the older rows arrive

#### Scenario: Short history

- **WHEN** every row falls inside the first load
- **THEN** no second read is made

### Requirement: No partial numbers

A figure that needs rows not yet loaded SHALL show a loading text instead of a number. This MUST cover project running totals, baselines, year scopes, trends and the pending count.

#### Scenario: Project started years ago

- **WHEN** a project's start month is not loaded yet
- **THEN** its running total shows 載入完整歷史中…

### Requirement: Failed history can be retried

If the background read fails, loaded views SHALL keep working, figures that need the history MUST say that it failed, and a retry control is offered on every tab.

#### Scenario: Retry

- **WHEN** the owner presses 重試 and the read succeeds
- **THEN** the waiting figures appear

### Requirement: Refresh sends only recent rows

A refresh SHALL return the rows of the recent 14 days when a fingerprint proves that the page's older rows still match the sheet, and otherwise the whole list. The result on screen MUST equal a full reload.

#### Scenario: Older row edited in the sheet

- **WHEN** an older row changes directly in the sheet
- **THEN** the next refresh returns the whole list and the page shows the change
