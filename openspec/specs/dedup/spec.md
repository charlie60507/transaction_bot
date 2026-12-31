## Purpose

Keeping the overlapping seven-day import from writing the same transaction twice.

## Requirements



### Requirement: Strict and loose keys

The import SHALL skip a candidate whose strict key (account, message id, time to the second, last four, amount) or loose key (account, time to the minute, amount) is already known. Keys MUST also cover rows added earlier in the same run.

#### Scenario: Same charge by two notices

- **WHEN** two emails report one charge with different last-four digits in the same minute
- **THEN** one row is kept

#### Scenario: Different minute

- **WHEN** two equal charges are three minutes apart
- **THEN** both are kept

### Requirement: Message id check for transfers only

A transfer whose message id is already recorded SHALL be skipped. This check MUST NOT apply to card charges, because one digest holds several charges under one message id.

#### Scenario: Digest already partly recorded

- **WHEN** a digest's first charge is recorded and its second is not
- **THEN** the second is added

### Requirement: Deleted rows are remembered

Known keys and message ids SHALL come from both `Transactions` and `Deleted`. A missing `Deleted` sheet MUST be treated as empty, not as an error. A row on its way back from `Deleted` is in at least one of them at every step.

#### Scenario: Deleted charge in the window

- **WHEN** a deleted charge's email is still inside the seven days
- **THEN** it is not imported again
