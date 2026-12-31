## Purpose

The way from an imported transaction to the email it came from.

## Requirements



### Requirement: Original email in the editor

The editor of a row that has a stored Gmail link SHALL show an envelope as a real link opening in a new tab.

#### Scenario: Check the source email

- **WHEN** the owner clicks the envelope of an imported row
- **THEN** the email opens in a new tab and the dashboard stays open

### Requirement: Nothing for rows without an email

A row without a Gmail link SHALL show no icon, not even a disabled one.

#### Scenario: Manual row

- **WHEN** a row was added by hand
- **THEN** no envelope is shown

### Requirement: Editor only

The link SHALL appear only in the editor. Rows in lists MUST NOT carry it.

#### Scenario: Row in a list

- **WHEN** a category lists its rows
- **THEN** no envelope is shown until a row is opened
