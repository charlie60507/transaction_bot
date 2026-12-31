## Purpose

The AI page of the dashboard: the weekly report as LINE received it, and questions about the ledger that Gemini turns into a query and the page answers from its own rows.

## Requirements

### Requirement: Weekly card

The page SHALL show the kept weekly report with the texts and amounts that were sent, its period, the four figures, the observations, the subscription lines and project spending other than zero. It MUST calculate nothing for the card. A missing or unexpected report MUST read as none, and the card then says that it appears after Monday's report.

#### Scenario: Row edited after Monday

- **WHEN** the owner edits a transaction of the reported week
- **THEN** the card keeps the texts and amounts of the report

#### Scenario: Nothing usable is kept

- **WHEN** the kept report is missing, broken or of another version
- **THEN** the card says that the report appears after Monday's LINE message, and questions still work

### Requirement: The card names its week

The card SHALL always show the dates it covers. When they are not those of the last finished week, it MUST also say that the review of that week has not been kept.

#### Scenario: The report of this Monday is missing

- **WHEN** the kept report is two weeks old
- **THEN** the card shows its own dates and names the last finished week as not kept

### Requirement: Rows behind an observation

An observation SHALL open the current rows behind it once they are loaded: the rows of its category in that week, or its one transaction. An empty list MUST say so.

#### Scenario: The row was deleted

- **WHEN** the owner opens an observation whose transaction was deleted
- **THEN** the list says that there are no such transactions any more

### Requirement: Questions become a checked query

`askLedger` SHALL turn a question into one query of a fixed set: total, top category, top merchant, largest rows, income, subscriptions, month end and comparison, with the periods and filters each accepts. A reply with an unknown or impossible value MUST be refused as invalid, and a combination outside the set as unsupported. No text of the model reaches the page.

#### Scenario: Unknown category

- **WHEN** Gemini returns a category the page did not send
- **THEN** the reply is refused and no figure is shown

#### Scenario: Question outside the set

- **WHEN** the owner asks for advice
- **THEN** the page says that it cannot answer this and offers examples

### Requirement: What is sent to Gemini

For a question the request SHALL hold only fixed instructions, the question, today's date, the category, project and account names and the checked query of the question before. It MUST NOT add transactions, amounts or a merchant list. A question has at most 100 characters. Questions, replies and the kept report MUST NOT be logged.

#### Scenario: Merchant in the ledger

- **WHEN** the owner asks which merchant cost the most
- **THEN** no merchant name of the ledger is in the request

### Requirement: Answers agree with the other pages

The page SHALL calculate every answer from its own rows, with the rules of 總覽 and 趨勢 for daily spending, projects, income, subscriptions, the month-end estimate and the baseline, and again on every render. A figure that one of those pages shows for the same month or year MUST be the same in the answer.

#### Scenario: Edit after an answer

- **WHEN** the owner changes the category of a counted row
- **THEN** the answer changes as 總覽 does

### Requirement: Which rows count

Without a category, merchant or project, a question SHALL count daily spending less refunds and name the project spending left out. A category or project counts its consumption. Merchant text counts consumption whose merchant name contains it, projects included, and names its refunds without subtracting them. An account MUST only narrow these to its own rows. An uncategorised transfer never counts.

#### Scenario: One account

- **WHEN** the owner asks what an account spent this month
- **THEN** the answer is its daily spending less its refunds, and the accounts add up to 總覽

### Requirement: Rows behind an answer

看這 N 筆 SHALL list exactly the rows an answer counted, refund rows included, and N MUST be their number. For a ranking they are the rows of the first; for a comparison, those of the period asked about.

#### Scenario: A counted row is deleted

- **WHEN** the owner deletes a row from that list
- **THEN** the list, N and the answer all leave it out

### Requirement: Comparison with the period before

A comparison SHALL use the period directly before. A running week, month or year is compared up to today with the same stretch of the one before, rows dated later are left out and named, and today is compared with all of yesterday. A percentage MUST appear only against a positive amount of a period covered by the records from its first day.

#### Scenario: The month before is shorter

- **WHEN** the owner compares March with February on 30 March
- **THEN** all of February is used and the answer names its number of days

#### Scenario: Before the first record

- **WHEN** the earlier period ends before the oldest row
- **THEN** the answer says that there is nothing earlier to compare with

### Requirement: Dates of page and server

The server SHALL return the date it used, and the page MUST NOT answer when that is not its own date. It then says that the date has changed and that the page must be opened again.

#### Scenario: Page left open past midnight

- **WHEN** the owner asks about 今天 after midnight on a page opened the day before
- **THEN** no figure is shown and the question stays

### Requirement: Waiting and failures

An answer that needs rows not loaded yet SHALL show a waiting text and fill in when they land. If the history fails, it says from which month rows are loaded and offers 重試. Without a key, network, quota or valid reply the question MUST stay with 重試 and no figure.

#### Scenario: Quota used up

- **WHEN** Gemini answers 429
- **THEN** the page says so and 重試 sends the same question again

### Requirement: Conversation

One question SHALL be out at a time. A follow-up sends the checked query before it, so that it keeps the subject. 清除對話 MUST empty the conversation and drop a reply that arrives later. The conversation is not stored. A suggested question MUST NOT name a merchant taken from the ledger.

#### Scenario: Follow-up

- **WHEN** the owner asks 那這個月呢？ after a question about 飲食 last month
- **THEN** the answer is about 飲食 this month

### Requirement: The question field stays in view

The field SHALL stand above the bottom bar on a phone, above the keyboard when that covers more, and at the foot of the conversation from 900 px. Enter MUST NOT send while text is being composed.

#### Scenario: Keyboard opens

- **WHEN** the owner taps the field on a phone
- **THEN** the field stays visible above the keyboard, and returns when it closes
