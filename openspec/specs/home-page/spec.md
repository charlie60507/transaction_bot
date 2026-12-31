## Purpose

The 首頁: this month at a glance and the rows waiting to be posted, on screen at once from the result of the last load.

## Requirements

### Requirement: This month at a glance

首頁 SHALL show the current month's daily spending, today's, the month-end estimate against a normal month and a small calendar in the heatmap's colours. The card MUST show the same figures as 總覽 and open it on the current month.

#### Scenario: Open the month

- **WHEN** the owner taps the card
- **THEN** 總覽 shows the current month

### Requirement: Rows waiting to be posted

首頁 SHALL list 待記帳 below the card on a phone, and beside the card and the add form from 900 px. The list itself is described in pending-queue.

#### Scenario: Post from 首頁

- **WHEN** the owner presses ✓ on a row
- **THEN** it leaves the list and the figures of the card stay the same

### Requirement: Opens from the last result

After each complete load, and after each refresh that follows a write, the page SHALL keep the card's figures and the pending rows. The next opening MUST draw 首頁 from them before the first load answers, marked 顯示上次的資料，更新中…, and change to 剛剛更新 once it has.

#### Scenario: Second opening on a day

- **WHEN** the owner opens the page again the same day
- **THEN** the card and the pending rows show at once and are then replaced by the new ones

#### Scenario: Import in between

- **WHEN** a bank row arrived since the last load
- **THEN** it appears when the first load answers

### Requirement: An earlier result carries its date

A result kept on an earlier day SHALL be shown with that date, and nothing in it MUST be called 今天. One from an earlier month MUST show only its pending rows and no month figures.

#### Scenario: Three days later

- **WHEN** the result was kept on 10/2 and today is 10/5
- **THEN** the page says 顯示 10/2 的資料，更新中… and the card 到 10/2 為止

#### Scenario: New month

- **WHEN** the result was kept in October and today is in November
- **THEN** the card waits and the pending rows are listed

### Requirement: An unusable result is no result

A kept result that is missing, incomplete, of an older format, dated in the future or too large SHALL be ignored, and the page opens on 載入中…. It MUST NOT cause an error.

#### Scenario: Half-written result

- **WHEN** one part of the kept result is missing
- **THEN** the page opens as if nothing had been kept

### Requirement: Changes made on the kept result last

Rows on the kept result SHALL be editable at once. A post, edit, add or delete made before the first load answers MUST survive that load and the history, even when it was read before the change reached the sheet. The pending count does not drop while older rows load.

#### Scenario: Post before the load answers

- **WHEN** the owner posts a row and the first load, read earlier, still has it pending
- **THEN** the row stays posted

#### Scenario: Very old pending row

- **WHEN** a pending row is older than the first load covers
- **THEN** it stays listed and counted until the history brings it

### Requirement: The kept result stays private

The kept result SHALL be stored in the dashboard's script properties under its own prefix, leaving every other property alone. Its content MUST NOT be logged, and it reaches the page as encoded text that no merchant name can turn into markup or script. A failed save or read changes nothing else.

#### Scenario: Save fails

- **WHEN** the server cannot store the result
- **THEN** the page goes on without a message and the next change tries again

#### Scenario: Hostile merchant name

- **WHEN** a merchant is called `</script>`
- **THEN** the page shows that text and runs nothing
