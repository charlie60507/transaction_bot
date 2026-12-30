## Purpose

Showing when in the day a transaction happened, and ordering a day by it.

## Requirements

### Requirement: Time is sent as text

Each transaction SHALL carry `hm`, `HH:mm` in Asia/Taipei, or empty when unknown. Midnight MUST be treated as unknown, because a date-only cell and a midnight cell are the same value in Apps Script.

#### Scenario: Date-only cell

- **WHEN** a row's cell holds only a date
- **THEN** `hm` is empty and no time is shown

### Requirement: Editor shows the time

The row editor SHALL show the time to the minute when known. Search results MUST show it with the date. Compact summary rows show the date only.

#### Scenario: Two charges at one shop

- **WHEN** two rows of one day differ only in time
- **THEN** their editors show the two times

### Requirement: One order within a day

The day view and 待記帳 SHALL order a day by time ascending with unknown times first, then by amount descending.

#### Scenario: Day without times

- **WHEN** no row of a day has a time
- **THEN** the rows are ordered by amount, largest first

### Requirement: Manual time is optional

The add dialog SHALL offer an optional time. Left blank, the row MUST be stored as a date only, never with the current or a made-up time.

#### Scenario: Time left blank

- **WHEN** the owner adds a row without a time
- **THEN** the cell shows only the date and the dashboard shows no time
