## Purpose

Removing any transaction so that it neither counts nor comes back with the next import.

## Requirements



### Requirement: Delete any row from its editor

Every row, imported or manual, SHALL offer 刪除 in its editor. It MUST delete at once without asking, and 復原 takes it back for five seconds. Rows in lists do not carry it.

#### Scenario: Delete a search result

- **WHEN** the owner opens a row found by search and presses 刪除
- **THEN** it is removed and 復原 is offered

#### Scenario: Change of mind

- **WHEN** the owner presses 復原 within five seconds
- **THEN** the row is back on the page and in the sheet

### Requirement: Deleted rows move to the Deleted sheet

The server SHALL copy the whole row to `Deleted`, creating the sheet when missing, before removing it from `Transactions`. Cells MUST keep their type, so that text such as `0123` stays text. Moving the row back by hand is enough to restore it.

#### Scenario: Import runs again

- **WHEN** a row deleted yesterday is still in the import window
- **THEN** the import does not add it again

### Requirement: Located by immutable id

A delete SHALL find its row by `交易 ID`, never by row number. Repeating a delete that already happened MUST succeed, and an unknown row is an error.

#### Scenario: Retry after a lost response

- **WHEN** a delete is sent again after its first run succeeded
- **THEN** it reports success and removes nothing else

#### Scenario: Two identical charges

- **WHEN** two rows share date, account, amount and merchant and one is deleted
- **THEN** only the chosen one goes

### Requirement: Immediate per-row feedback

The row SHALL show 刪除中… with its controls disabled until the server answers. Other rows MUST stay usable. On failure the row returns to normal with a message.

#### Scenario: Two deletes in a row

- **WHEN** the owner deletes a second row while the first delete runs
- **THEN** both rows show 刪除中… and both are deleted

### Requirement: Delete returns no list

The dashboard delete SHALL answer only that it succeeded. The page MUST remove the row itself and use its normal refresh afterwards, so a failed refresh never reports the delete as failed.

#### Scenario: Refresh fails afterwards

- **WHEN** the delete succeeds and the following read fails
- **THEN** the row stays gone

### Requirement: Restore a deleted row

`restoreTxn` SHALL move a row from `Deleted` back to its date in `Transactions` under the script lock, with the same cells and `交易 ID`. It MUST be written there before it leaves `Deleted`, so that it is always in at least one of them. Repeating it changes nothing.

#### Scenario: Interrupted restore

- **WHEN** a restore stops after the row was written back
- **THEN** a retry removes the copy in `Deleted` and adds nothing

#### Scenario: Unknown row

- **WHEN** the id is in neither sheet
- **THEN** it fails and nothing is written
