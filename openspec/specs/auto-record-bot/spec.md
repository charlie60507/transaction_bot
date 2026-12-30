## Purpose

The hourly import that turns bank notification emails into rows of `Transactions`.

## Requirements

### Requirement: Import the last seven days

The import SHALL scan the last seven days of Gmail for 富邦 card charges, 富邦 臺幣 transfers, 國泰 consumption digests and 國泰 transfers, and append what is new. A digest MUST yield one row per listed charge. It runs in the dashboard's project, and if another run holds the lock it skips.

#### Scenario: Digest with three charges

- **WHEN** one 國泰 digest lists three charges
- **THEN** three rows are added

#### Scenario: Overlapping runs

- **WHEN** a run cannot get the lock
- **THEN** it ends without writing

### Requirement: Imported rows

An imported row SHALL be unposted and carry account, time, last four, amount, merchant, Gmail link, message id and a new `交易 ID`. Dates, sheet order and checkboxes MUST stay consistent after the append.

#### Scenario: New charge

- **WHEN** a card charge email arrives
- **THEN** its row appears in 待記帳 with a link to the email

### Requirement: Bank transfers stay transfers

A row imported from a bank-transfer notification SHALL have type 轉帳, and other imported rows 支出. A transfer MUST NOT be changed to 支出 to make it count; giving it a category is what counts it.

#### Scenario: Transfer imported

- **WHEN** a 富邦 transfer email is imported
- **THEN** its type is 轉帳 and it has no category

### Requirement: One row per 富邦 transfer

When 富邦 sends both an initiation notice and a fuller notice for one transfer, the import SHALL keep only the fuller one.

#### Scenario: Two notices

- **WHEN** both notices are in the window
- **THEN** one row is added
