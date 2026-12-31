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

Every write to the sheet, from the dashboard, the Gmail import or LINE, SHALL hold the dashboard project's script lock. `saveHomeSnapshot` and keeping the cost of a question MUST NOT take it, because they only write their own script properties.

#### Scenario: Edit during an import

- **WHEN** the owner edits a row while the import runs
- **THEN** the two do not interleave

### Requirement: Aggregation stays out of the dashboard endpoints

Dashboard endpoints SHALL return transactions and settings, and the page computes every total of transactions. The server sums only two things: the weekly report, which MUST be calculated only for the `Ledger` library and reaches the page as the kept copy of what was sent, and the costs of the questions per month.

#### Scenario: Change a category on the page

- **WHEN** the owner changes a row's category
- **THEN** totals are recomputed in the page without a server call for totals

#### Scenario: Open the page after a weekly report

- **WHEN** the owner opens the page
- **THEN** the report kept when LINE received it is injected as it is stored

### Requirement: One record per question

For each question on the AI page with a known cost, the server SHALL write one script property of its own, holding only the month in Asia/Taipei, a random id and the unrounded cost. It MUST NOT take a lock, and MUST NOT change, merge or delete a kept record. A failure of this MUST NOT fail the answer. LINE entries, classification and the weekly report add nothing.

#### Scenario: Two questions at once

- **WHEN** a phone and a computer ask at the same moment
- **THEN** both questions are in the total exactly once

#### Scenario: The store refuses the write

- **WHEN** the cost of a question cannot be kept
- **THEN** the answer and its cost are returned, without totals

### Requirement: Reading the kept costs

The server SHALL give the page the count and sum per month when it opens and with every reply of Gemini, the question just kept included. A month with a broken record MUST have no sum. A failed read, or a record without a valid month, makes the whole result unreadable. None of these MUST read as empty.

#### Scenario: Broken record

- **WHEN** one record of a month is not a positive number
- **THEN** that month has no sum, the other months keep theirs, and no record is changed
