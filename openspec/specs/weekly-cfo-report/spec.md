## Purpose

A short weekly spending review pushed to the owner on LINE, in which every number is computed and none is invented.

## Requirements

### Requirement: Monday push covering the finished week

A Monday 08:00 Asia/Taipei trigger SHALL push one report covering the preceding Monday to Sunday. A week already sent MUST NOT be sent again, and a failed push leaves it unsent. The operator's manual sender ignores and does not change this record.

#### Scenario: Trigger fires twice

- **WHEN** the trigger runs twice in one week
- **THEN** one report arrives

#### Scenario: LINE rejects the push

- **WHEN** the push returns an error
- **THEN** the week is not marked as sent

### Requirement: The sent report is kept for the page

After a successful scheduled push the report SHALL be kept in the dashboard project with the texts and amounts the LINE card showed. A failed keep MUST NOT change the result of the send: the week stays sent and is not pushed again, and the earlier kept report stays. A failed push and the manual sender keep nothing.

#### Scenario: Keeping fails

- **WHEN** the push succeeds and the report cannot be kept
- **THEN** the week counts as sent, one card was pushed and the page still has the report before it

#### Scenario: Manual send

- **WHEN** the operator runs the manual sender
- **THEN** the kept report does not change

### Requirement: Computed facts

The report SHALL show the week's daily spending net of refunds, the month to date, a month-end projection, the baseline and project spending when present, by the dashboard's definitions of consumption and project. The projection MUST be month-to-date per elapsed day and is unavailable without recorded daily spending.

#### Scenario: First Monday of a month

- **WHEN** the report runs on the 1st
- **THEN** the projection is unavailable and last month's spending is not used for it

### Requirement: At most two observations

The report SHALL name at most two observations, largest excess first: a category above 1.5 times its 12-week median by 1,000 or more, a charge of 3,000 or more at three times its category's median, or a merchant unseen for a year at 1,000 or more. A row or merchant MUST NOT appear twice.

#### Scenario: One large purchase

- **WHEN** one purchase triggers both a category and a large-charge observation
- **THEN** it is reported once

### Requirement: Wording cannot change the facts

Gemini may word the conclusion and observations, but its text SHALL be used only if every number occurs in the computed facts, no amount is written in Chinese numerals and the verdict agrees. Otherwise, or if Gemini fails, the report MUST go out with fixed wording.

#### Scenario: Invented number

- **WHEN** Gemini returns a number that is not in the facts
- **THEN** its wording is discarded and the fixed wording is sent

### Requirement: Subscription changes

The report SHALL list the week's subscription changes in fixed wording, each with a 忽略 button. Without changes the section MUST be absent.

#### Scenario: Missed charge

- **WHEN** a monthly charge did not arrive in time
- **THEN** the line allows for both a cancellation and a charge the bot cannot see
