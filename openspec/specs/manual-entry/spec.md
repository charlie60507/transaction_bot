## Purpose

Adding a transaction by hand, for cash and accounts that send no email.

## Requirements



### Requirement: Add form

＋ SHALL open a form for amount, type (支出, 收入 or 轉帳), category, source, merchant, date and optional time, starting on today, or on the chosen calendar day, with 未分類. A desktop 首頁 shows it beside 待記帳. A date and an amount above zero MUST be present before anything is sent.

#### Scenario: Missing amount

- **WHEN** the owner saves without an amount
- **THEN** the amount is marked and nothing is sent

#### Scenario: Keypad

- **WHEN** the owner taps 1, 2 and 0 on the phone keypad
- **THEN** the button reads 記下 $120

### Requirement: Source is a closed list

來源 SHALL offer the configured accounts in their order, then every other account seen on transactions. The first MUST be preselected, or the account just created in settings. No account name is written into the page.

#### Scenario: Historical account

- **WHEN** 台新 appears on old rows but is not configured
- **THEN** it is still offered, after the configured accounts

#### Scenario: Account just created

- **WHEN** the owner creates 中信 in settings and opens the add form
- **THEN** 中信 is selected

### Requirement: Manual rows are posted and identified

A manual row SHALL be written as posted, with a `manual-` message id, its own `交易 ID` and its category in K, inserted in date order. A blank source MUST be stored as 現金.

#### Scenario: Backdated entry

- **WHEN** the owner adds a row dated last month
- **THEN** it is inserted among that month's rows

### Requirement: Optimistic add

The new row SHALL appear at once and take the server's identity when saved. 復原 deletes it again. If the add fails the row MUST be removed and the failure shown. An add started from the calendar keeps its day open.

#### Scenario: Add fails

- **WHEN** the server rejects the add
- **THEN** the row disappears and 新增失敗 is shown
