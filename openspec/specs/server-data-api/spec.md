## Purpose

The contract between the dashboard page and its Apps Script server: the endpoints, the shape of a transaction, how a row is identified and how writes are serialised.

## Requirements



### Requirement: Endpoint inventory

The page SHALL call only `getDashboardData`, `getTxnsBefore`, `getRecentTxns`, `updateTxns`, `addTxn`, `deleteTxn`, `restoreTxn`, `saveHomeSnapshot`, `askLedger`, `addAccountSource`, `addCategory`, `setCategoryOrder`, `setCategoryProject` and `setDailyBaseline`. Every target MUST exist, which the offline gate checks. `updateTxn` and `getAllTxns` remain for pages opened before a deploy.

#### Scenario: Misspelled target

- **WHEN** the page calls a function the server lacks
- **THEN** the gate fails and nothing is deployed

### Requirement: Normalised transactions

The server SHALL send each dated row as plain fields: date parts, `hm`, type, counted `amount`, `charged`, `mine`, category, merchant, account, last four, Gmail link, ids and posted. A blank type MUST read as 支出, and the category MUST come from K only, blank meaning 未分類.

#### Scenario: Bank category only

- **WHEN** G holds a bank category and K is blank
- **THEN** the row is 未分類

#### Scenario: Blank trailing rows

- **WHEN** the sheet has rows with no date
- **THEN** they are not sent

### Requirement: Immutable row identity

Every row SHALL have a UUID in `交易 ID`, a column located by header name. Missing ids MUST be filled in on load and before writes. Edits and deletes use this id, never a row number. An id that matches nothing fails without writing.

#### Scenario: Sheet re-sorted

- **WHEN** the import re-sorts the sheet while the page is open
- **THEN** a later edit still lands on the intended row

### Requirement: Batch updates are independent

`updateTxns` SHALL apply its items under one lock and return a result for each. One invalid item MUST NOT stop the others, and no transaction list is returned.

#### Scenario: Mixed batch

- **WHEN** one of three items is invalid
- **THEN** two are written and the third reports its error

### Requirement: Writes share one lock

Every write to the sheet, from the dashboard, the Gmail import or LINE, SHALL hold the dashboard project's script lock. `saveHomeSnapshot` MUST NOT take it, because it only writes its own script properties.

#### Scenario: Edit during an import

- **WHEN** the owner edits a row while the import runs
- **THEN** the two do not interleave

### Requirement: Aggregation stays out of the dashboard endpoints

Dashboard endpoints SHALL return transactions and settings, and the page computes its own totals. The weekly report is the one server-side aggregation and MUST be calculated only for the `Ledger` library. The page receives the kept copy of the report that was sent; the server MUST NOT calculate anything for it.

#### Scenario: Change a category on the page

- **WHEN** the owner changes a row's category
- **THEN** totals are recomputed in the page without a server call for totals

#### Scenario: Open the page after a weekly report

- **WHEN** the owner opens the page
- **THEN** the report kept when LINE received it is injected as it is stored
