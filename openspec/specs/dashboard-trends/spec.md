## Purpose

The 趨勢 tab: many periods side by side around the selected one.

## Requirements

### Requirement: Spending chart around the selection

趨勢 SHALL chart twelve months around the selected month, or every year since the first in year scope, as stacked bars of daily and project spending with an income line when there is income. A running period MUST be drawn faded. The window moves only as far as needed to keep the selection in view.

#### Scenario: Select from the chart

- **WHEN** the owner taps another bar
- **THEN** that period becomes the selection and the window does not move

#### Scenario: Less than a year of data

- **WHEN** only eight months hold data
- **THEN** eight bars are drawn

### Requirement: Daily-only view

The chart SHALL offer 日常＋專案 and 只看日常. In month scope, 只看日常 MUST add the current baseline as a line and a three-month average.

#### Scenario: Daily only

- **WHEN** the owner chooses 只看日常 in month scope
- **THEN** project segments disappear and the baseline and average lines appear

### Requirement: Period table with one expanded detail

Below the chart, 每月明細 or 每年明細 SHALL list the same periods newest first, with daily, each project and total outflow. The selected period MUST be expanded with its top five merchants, its subscription charges and a link to 總覽.

#### Scenario: Jump to the overview

- **WHEN** the owner taps 在總覽看這個月
- **THEN** 總覽 opens on that month

### Requirement: Readable on a phone

At 640 px and below the periods SHALL be shown as blocks instead of a table, with total outflow always visible and no sideways scrolling needed.

#### Scenario: Phone width

- **WHEN** the page is 390 px wide
- **THEN** each unselected period is one line with its 總流出
