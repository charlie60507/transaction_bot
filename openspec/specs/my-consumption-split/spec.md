## Purpose

Recording how much of a card charge was the owner's own consumption, so that money fronted for others is not counted as spending.

## Requirements

### Requirement: Own consumption is stored beside the charge

The `我的消費` column SHALL hold the owner's own part of a 支出 charge, located by header name and created on first use. Blank MUST mean the whole charge, zero means none of it, and an invalid or negative cell is treated as blank.

#### Scenario: Blank cell

- **WHEN** a 7,000 charge has no 我的消費
- **THEN** 7,000 counts

#### Scenario: Nothing was mine

- **WHEN** 我的消費 is 0
- **THEN** the row counts as 0 and stays listed

### Requirement: Every figure uses own consumption

Totals, categories, calendar, trends, projects, subscriptions and the weekly report SHALL count 我的消費 instead of the charge. Type and category MUST NOT change because of a split. A 轉帳 row always counts its full amount.

#### Scenario: Dinner for friends

- **WHEN** a 7,000 charge is split to 2,000
- **THEN** every spending figure counts 2,000 and the row also shows 刷 7,000

#### Scenario: Transfer with a stray value

- **WHEN** a 轉帳 row holds a 我的消費 value
- **THEN** the value is ignored

### Requirement: Split from the amount

Tapping the amount of a 支出 row SHALL open and close the split editor. Other types MUST NOT get one. It saves on Enter or 確定, never on blur. A blank or an amount equal to the charge clears the split.

#### Scenario: Clear a split

- **WHEN** the owner empties the field and confirms
- **THEN** the cell is blank and the full charge counts

#### Scenario: Leave without saving

- **WHEN** the owner taps elsewhere with a number typed
- **THEN** nothing is written

### Requirement: More than the charge is allowed

A value above the charge SHALL be accepted, since someone else may have paid part of the owner's share. The editor MUST explain it without blocking.

#### Scenario: Friend paid part

- **WHEN** the owner enters 1,200 on a 1,000 charge
- **THEN** a note explains the extra 200 and the value can be saved
