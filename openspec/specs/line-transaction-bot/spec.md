## Purpose

Recording transactions by sending the owner's LINE bot a message, without ever writing a guess.

## Requirements

### Requirement: Owner only

The webhook SHALL act only on calls carrying the URL secret and events from the owner's LINE user id. Everything else MUST get no write and no reply. It always answers HTTP 200.

#### Scenario: Stranger writes to the bot

- **WHEN** another LINE user sends a message
- **THEN** nothing is written and nothing is replied

### Requirement: Free text to transactions

A text message SHALL be parsed into one or more entries with date, optional time, amount, merchant, type and account. A missing date MUST mean today in Asia/Taipei, a missing type 支出, and a missing account 現金.

#### Scenario: Two entries in one message

- **WHEN** the owner sends 午餐 180 晚餐 250
- **THEN** two rows are written for today on 現金

### Requirement: Nothing is written from a doubtful parse

If parsing fails, or any entry has an invalid date or an amount that does not literally appear in the message, the bot SHALL write nothing from that message and MUST say so with an example.

#### Scenario: Amount not in the text

- **WHEN** the parse returns an amount the message does not contain
- **THEN** no row is written and the reply shows how to phrase an entry

### Requirement: Unknown account is asked, not guessed

An account SHALL match a known account exactly, ignoring case. Otherwise the entry waits up to 24 hours while the bot offers up to 12 accounts and 取消. Several unmatched entries MUST be asked one at a time, and matched ones are written meanwhile.

#### Scenario: Mistyped account

- **WHEN** the message says 國秦 and no such account exists
- **THEN** the bot offers accounts to tap and writes the entry only after a choice

#### Scenario: Tapped twice

- **WHEN** a choice is tapped again after being used
- **THEN** the bot answers 這筆已處理 and writes nothing

### Requirement: Same rows as the dashboard

LINE rows SHALL be written through the dashboard's own add code and lock, as posted manual rows. Every entry of a write MUST be valid before the first is written. The category comes from the keyword rules, then Gemini, and no rule is learned.

#### Scenario: Row written from LINE

- **WHEN** an entry is recorded
- **THEN** it is indistinguishable from a manual dashboard row

### Requirement: Confirmation with undo

The reply SHALL list each written row with a 撤銷 button, which deletes that row through the dashboard's delete path. For 國泰 and 富邦 it MUST warn that the card is also imported automatically.

#### Scenario: Undo

- **WHEN** the owner taps 撤銷
- **THEN** the row moves to `Deleted` and the bot answers 已撤銷

#### Scenario: Undo twice

- **WHEN** the row is already gone
- **THEN** the bot answers 這筆已不存在

### Requirement: Redelivered events are ignored

A webhook event already handled within seven days SHALL NOT be handled again.

#### Scenario: LINE redelivers

- **WHEN** LINE sends the same event twice
- **THEN** one row is written
