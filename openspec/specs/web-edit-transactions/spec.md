## Purpose

Correcting a transaction from the dashboard: which fields can change, what each writes, and how writes reach the sheet in order.

## Requirements



### Requirement: One editor from every list

A row in 待記帳, a day, a category or 最近記過的, and a search result, SHALL open the same editor for merchant, amount, category, type, split and deletion. An amount field MUST be offered for 支出 and 轉帳 only. Its main button is 完成並記帳 on a pending row and 完成 on a posted one, which also offers 放回待記帳.

#### Scenario: Same controls everywhere

- **WHEN** the owner opens one row in 待記帳 and later from a search result
- **THEN** both offer the same controls and values

#### Scenario: Income row

- **WHEN** a 收入 row is opened
- **THEN** its amount is shown and has no field

#### Scenario: Posted row

- **WHEN** a posted row is opened
- **THEN** its main button closes the editor and writes nothing

### Requirement: Field to column mapping

An edit SHALL write merchant to F, category to K, type to J and posted to A, and MUST leave the automatic category in G untouched. The type MUST be 支出, 收入 or 轉帳. Clearing the category blanks K. Every field of a patch MUST be valid before any cell is written.

#### Scenario: Clear a category

- **WHEN** the owner taps the current category again
- **THEN** K becomes blank and the row shows 未分類

#### Scenario: One invalid field

- **WHEN** a patch holds a valid merchant and a zero amount
- **THEN** nothing is written

### Requirement: Amount correction

A corrected amount SHALL be greater than zero. It MUST write E, except on a split 支出 row, where the displayed amount is 我的消費 and that cell is written so the card charge survives.

#### Scenario: Correct a transfer

- **WHEN** the owner changes a transfer from 500 to 550
- **THEN** E becomes 550 and the type stays 轉帳

#### Scenario: Correct a split row

- **WHEN** a charge of 7,000 split to 2,000 is corrected to 2,500
- **THEN** 我的消費 becomes 2,500 and E stays 7,000

### Requirement: Category grid

The editor and the add form SHALL offer the categories as a grid with icons in the configured order, the first nine and 更多 when there are more than ten. The current one MUST be in sight. In the editor a tap saves at once, and tapping the current one clears it.

#### Scenario: Category further down

- **WHEN** a row's category is the twelfth of the list
- **THEN** it is shown in the ninth place, marked as current

#### Scenario: Change it

- **WHEN** the owner taps 交通
- **THEN** the row becomes 交通 at once

### Requirement: Merchant drafts survive repaints

Unsaved merchant text SHALL be kept through any repaint and saved on Enter or when the field loses focus. Input-method composition MUST NOT trigger a save, and Escape abandons the draft. Posting a row MUST send its unsaved merchant text and amount in the same write.

#### Scenario: Post straight after typing

- **WHEN** the owner edits a merchant and presses 完成並記帳 without leaving the field
- **THEN** the new name and the tick are saved together

### Requirement: Optimistic with honest failure

An edit SHALL show at once. If its write fails, the field MUST return to its earlier value and the page MUST say that the write failed.

#### Scenario: Server rejects an edit

- **WHEN** a category write fails
- **THEN** the old category returns and 寫入失敗 is shown

### Requirement: Writes leave in order

All row writes, deletes and restores SHALL pass through one page-wide queue with one call in flight. Consecutive edits waiting together MUST go as one `updateTxns` call, and a delete or a restore goes alone. Edits to a row still being added wait for it.

#### Scenario: Rapid ticks

- **WHEN** the owner ticks six rows quickly
- **THEN** at most two calls are sent and none of the six reappears as pending

### Requirement: Refresh once after writing

After its writes settle and nothing is in flight, the page SHALL read the current list once. A read overtaken by a later edit MUST be discarded and repeated, and the page repaints only if something changed.

#### Scenario: New bank row arrives

- **WHEN** the import adds a row while the owner is ticking others
- **THEN** the row appears after the last tick, without a reload
