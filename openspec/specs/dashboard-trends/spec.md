## Purpose

The 趨勢 page: many periods side by side around the selected one.

## Requirements



### Requirement: Spending chart around the selection

趨勢 SHALL chart twelve months around the selected month, or every year since the first in 年, as bars of daily spending net of refunds. The selected bar MUST stand out. The window moves only as far as needed to keep the selection in view.

#### Scenario: Select from the chart

- **WHEN** the owner taps another bar
- **THEN** that period becomes the selection and the window does not move

#### Scenario: Less than a year of data

- **WHEN** only eight months hold data
- **THEN** eight bars are drawn

### Requirement: Projects on request

The chart SHALL show daily spending only until 含專案 is on, which adds the projects on top of each bar. In 月 a dashed line marks the current baseline, and 含專案 MUST NOT move it.

#### Scenario: Projects included

- **WHEN** the owner turns 含專案 on
- **THEN** each bar grows by its projects and the selected period reads 日常 plus 專案

#### Scenario: Year scope

- **WHEN** 年 is selected
- **THEN** no dashed line is drawn

### Requirement: The selected period in detail

Below the chart, 趨勢 SHALL show the selected period's total with its comparison and a link to its categories on 總覽. 看更多 MUST show total outflow, projects, income, the subscriptions charged and the five merchants with the most spending.

#### Scenario: Jump to the overview

- **WHEN** the owner taps 看類別
- **THEN** 總覽 opens on that period

#### Scenario: Open the details

- **WHEN** the owner taps 看更多 and then another bar
- **THEN** the details stay open and follow the selection

### Requirement: One honest axis

Every bar chart SHALL have an axis from 0 with at most five steps of 1, 2 or 5 times a power of ten, and each bar's height MUST be its value on that axis. There is no control to change the kind of chart: the period decides it.

#### Scenario: Large amounts

- **WHEN** the highest month is 43,000
- **THEN** the axis runs from 0 to 5 萬 in steps of 1 萬

#### Scenario: More refunded than spent

- **WHEN** a month's refunds exceed its spending
- **THEN** its bar has no height and its figure keeps its sign
