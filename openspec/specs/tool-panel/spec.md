## Purpose

The dashboard page as a whole: how it is served, its frame, its three pages and the ways into search, 復原, and the states every page shares.

## Requirements



### Requirement: Private full-page Web App

The dashboard SHALL be served by `doGet` as one page, `ToolPanel.html`, running as the deploying user and accessible only to that user. The page MUST receive today's date in Asia/Taipei, the spreadsheet URL and the kept home result from the server.

#### Scenario: Owner opens the deployed URL

- **WHEN** the owner opens the Web App URL
- **THEN** the page loads and renders their transactions

#### Scenario: Clock comes from the server

- **WHEN** the browser is in another time zone
- **THEN** the current month and day are those of Asia/Taipei

### Requirement: Three pages

The page SHALL offer 首頁, 總覽 and 趨勢, opening on 首頁. They MUST be a bottom bar on a phone, with ＋ in its middle, and tabs in the header from 900 px. Beside them a 搜尋 button opens search; it is no page and MUST NOT be marked as the current one. Changing the page closes open lists and the editor.

#### Scenario: Opening the dashboard

- **WHEN** the owner opens the dashboard
- **THEN** 首頁 shows, with this month and 待記帳

#### Scenario: Changing the page

- **WHEN** the owner opens a category on 總覽, moves to 趨勢 and back
- **THEN** 總覽 shows with no list open

#### Scenario: The 搜尋 button

- **WHEN** the owner presses 搜尋 in the bottom bar on 趨勢
- **THEN** search opens over 趨勢, which stays the current page

### Requirement: Always within reach

The header SHALL offer search, the spreadsheet link and settings on every page, in that order, and ＋ MUST be available on each. Settings MUST wait for the first load, because it shows and writes the lists of the sheet. The frame and the search field stay mounted while the page re-renders.

#### Scenario: Any page

- **WHEN** the owner moves between the pages
- **THEN** search, the spreadsheet link, settings and ＋ remain available

#### Scenario: Before the first load

- **WHEN** only the kept home result is on screen
- **THEN** the settings button is disabled

### Requirement: Loading and error states

Without a kept home result the page SHALL show 載入中… until the first data arrives. A failed first load MUST show the error with 重試, never an empty dashboard. With a kept result, 重試 and the error show above every page.

#### Scenario: First load fails

- **WHEN** the server call fails and nothing was kept
- **THEN** the page shows 載入失敗 with the message and 重試

#### Scenario: Retry

- **WHEN** the owner presses 重試 and the load succeeds
- **THEN** the page shows the data without a reload

### Requirement: 復原 for five seconds

Posting a row or a day, putting a row back, adding and deleting SHALL each offer 復原 for five seconds. A new action MUST take the place of the one before. A write that fails takes its 復原 away.

#### Scenario: Take back a day

- **WHEN** the owner posts a day of three rows and presses 復原
- **THEN** the three rows are pending again, on the page and in the sheet

#### Scenario: Too late

- **WHEN** five seconds have passed
- **THEN** 復原 is gone and the action stands

### Requirement: 復原 agrees with the sheet

復原 SHALL follow the write it takes back in the same queue, so that pressed before, during or after it the page and the sheet end up the same. If the 復原 fails, the page MUST show what the sheet holds and say 復原失敗. Posting the row again meanwhile MUST count, with any amount typed.

#### Scenario: Pressed while the write runs

- **WHEN** the owner presses 復原 before the server has answered
- **THEN** the reverse write follows and both end at the earlier state

#### Scenario: 復原 fails

- **WHEN** the reverse write is rejected after the post landed
- **THEN** the row shows as posted again with 復原失敗

#### Scenario: Posted again before the first answer

- **WHEN** the owner posts a row, presses 復原, types another amount and posts it again before the server has answered
- **THEN** the row is posted with that amount, on the page and in the sheet

### Requirement: Readable on a phone and a desktop

Every page SHALL work from 390 px without sideways scrolling, with controls of at least 44 by 44 px; the bars of a chart are tall but may be narrower. Day lists, the editor and the add form MUST open as sheets, and search as a full-screen page, that keep the page behind them out of reach.

#### Scenario: Phone width

- **WHEN** the page is 390 px wide
- **THEN** nothing scrolls sideways and every control can be tapped
