## Purpose

The split between everyday spending and long-running projects such as a house or a wedding, and the baseline that everyday spending is judged against.

## Requirements



### Requirement: Consumption definition

Consumption SHALL mean every 支出 row plus every 轉帳 row whose category is neither blank nor 未分類. Income MUST exclude 退款, which is a refund. An uncategorised transfer counts nowhere.

#### Scenario: Categorised transfer

- **WHEN** a bank transfer is given the category 個人
- **THEN** it stays 轉帳 and its amount counts as 個人 spending

#### Scenario: Uncategorised transfer

- **WHEN** a transfer has no category
- **THEN** it appears in no spending or income total

### Requirement: Project categories

A category SHALL count as a project only when it is listed with a start month in the settings. Its consumption MUST be left out of daily totals, the heatmap and the normal month, and shown in the 專案 list with the period's amount and a running total from its start month to the end of the period.

#### Scenario: Project spending in a month

- **WHEN** 房屋 is a project and a renovation charge lands in the month
- **THEN** 日常支出 is unchanged and the 專案 list includes the charge

#### Scenario: No projects configured

- **WHEN** no category is a project
- **THEN** the 專案 list is not shown

### Requirement: Refunds offset daily spending

A refund SHALL reduce daily spending whatever it was for, and MUST NOT reduce a project's total.

#### Scenario: Refund of a project purchase

- **WHEN** a refund for a project purchase is recorded as 收入 / 退款
- **THEN** daily spending goes down and the project total does not change

### Requirement: Baseline choice

The baseline SHALL be either the median daily total of up to twelve complete months before the selected month, none earlier than 2025-10 and never the running month, or the owner's monthly budget. A month with no rows MUST count as zero.

#### Scenario: Median window

- **WHEN** the selected month is 2026-09 and the median is chosen
- **THEN** the baseline is the median of 2025-10 through 2026-08

#### Scenario: Budget chosen

- **WHEN** the owner sets a monthly budget
- **THEN** the headline and the heatmap use the budget, and category marks still use medians
