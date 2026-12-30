## Purpose

Removing any transaction so that it neither counts nor comes back with the next import.

## Requirements

### Requirement: Delete any editable row

Every row in the editor SHALL offer delete, imported or manual, on every surface that uses the editor. Compact summary rows MUST NOT. Deleting asks for confirmation naming merchant, date and amount.

#### Scenario: Cancel

- **WHEN** the owner cancels the confirmation
- **THEN** nothing changes

#### Scenario: Delete a search result

- **WHEN** the owner deletes a row found by search
- **THEN** it is removed as from any other surface

### Requirement: Deleted rows move to the Deleted sheet

The server SHALL copy the whole row to `Deleted`, creating the sheet when missing, before removing it from `Transactions`. Moving the row back by hand MUST be enough to restore it.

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

Confirming SHALL close the dialog at once and show the row as 刪除中… with its controls disabled until the server answers. Other rows MUST stay usable. On failure the row returns to normal with a message.

#### Scenario: Two deletes in a row

- **WHEN** the owner confirms a second delete while the first runs
- **THEN** both rows show 刪除中… and both are deleted

### Requirement: Delete returns no list

The dashboard delete SHALL answer only that it succeeded. The page MUST remove the row itself and use its normal refresh afterwards, so a failed refresh never reports the delete as failed.

#### Scenario: Refresh fails afterwards

- **WHEN** the delete succeeds and the following read fails
- **THEN** the row stays gone and 已刪除 was shown
