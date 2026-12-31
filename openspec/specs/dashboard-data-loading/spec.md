## Purpose

Getting a usable dashboard on screen quickly without ever showing a number computed from only part of its rows.

## Requirements



### Requirement: Recent months first

The page SHALL first load the transactions of the recent 13 months with the settings, render, then fetch the older rows once in the background. A kept home result MUST only bridge the wait for this load.

#### Scenario: Opening the dashboard

- **WHEN** the sheet holds six years of rows
- **THEN** the current month is usable before the older rows arrive

#### Scenario: Short history

- **WHEN** every row falls inside the first load
- **THEN** no second read is made

### Requirement: No partial numbers

A figure that needs rows not yet loaded SHALL show a loading text instead of a number. This MUST cover project running totals, baselines, year scopes, trends and, without a kept home result, the pending count.

#### Scenario: Project started years ago

- **WHEN** a project's start month is not loaded yet
- **THEN** its running total shows 載入完整歷史中…

### Requirement: Failed loads can be retried

If the first or the background read fails, what is on screen SHALL keep working, figures that need the missing rows MUST NOT be shown, and 重試 is offered on every page.

#### Scenario: Retry

- **WHEN** the owner presses 重試 and the read succeeds
- **THEN** the waiting figures appear

#### Scenario: First load fails with a kept result

- **WHEN** the first read fails while the kept home result is on screen
- **THEN** 首頁 keeps it, marked 更新失敗, and 總覽 and 趨勢 show no figure

### Requirement: Refresh sends only recent rows

A refresh SHALL return the rows of the recent 14 days when a fingerprint proves that the page's older rows still match the sheet, and otherwise the whole list. The result on screen MUST equal a full reload.

#### Scenario: Older row edited in the sheet

- **WHEN** an older row changes directly in the sheet
- **THEN** the next refresh returns the whole list and the page shows the change
