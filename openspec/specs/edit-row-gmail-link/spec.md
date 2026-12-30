## Purpose

The way from an imported transaction to the email it came from.

## Requirements

### Requirement: Original email on the edit row

An editable row that has a stored Gmail link SHALL show an envelope icon beside the amount, as a real link opening in a new tab.

#### Scenario: Check the source email

- **WHEN** the owner clicks the envelope on an imported row
- **THEN** the email opens in a new tab and the dashboard stays open

### Requirement: Nothing for rows without an email

A row without a Gmail link SHALL show no icon, not even a disabled one.

#### Scenario: Manual row

- **WHEN** a row was added by hand
- **THEN** no envelope is shown

### Requirement: Editing surfaces only

The link SHALL appear only in the row editor. Compact summary rows MUST NOT carry it.

#### Scenario: Collapsed category row

- **WHEN** a category lists its rows collapsed
- **THEN** no envelope is shown until a row is opened
