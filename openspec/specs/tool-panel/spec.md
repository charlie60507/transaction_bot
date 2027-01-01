## Purpose

The dashboard page as a whole: how it is served, its frame, its four pages and the way into search, 復原, and the states every page shares.

## Requirements



### Requirement: Private full-page Web App

The dashboard SHALL be served by `doGet` as one page, `ToolPanel.html`, running as the deploying user and accessible only to that user. The page MUST receive today's date in Asia/Taipei, the spreadsheet URL, the kept home result and the kept weekly report from the server.

#### Scenario: Owner opens the deployed URL

- **WHEN** the owner opens the Web App URL
- **THEN** the page loads and renders their transactions

#### Scenario: Clock comes from the server

- **WHEN** the browser is in another time zone
- **THEN** the current month and day are those of Asia/Taipei

### Requirement: Four pages

The page SHALL offer 首頁, 總覽, 趨勢 and AI, opening on 首頁. They MUST be a bottom bar on a phone, with ＋ in its middle, and tabs in the header from 900 px. Search is no page; the icon in the header is the only way into it. Changing the page closes open lists and the editor.

#### Scenario: Opening the dashboard

- **WHEN** the owner opens the dashboard
- **THEN** 首頁 shows, with this month and 待記帳

#### Scenario: Changing the page

- **WHEN** the owner opens a category on 總覽, moves to 趨勢 and back
- **THEN** 總覽 shows with no list open

#### Scenario: Search from a page

- **WHEN** the owner presses the search icon on AI
- **THEN** search opens over AI, which stays the current page

### Requirement: The frame stands still on a phone

Below 900 px only the content SHALL scroll, in one box of its own, while the document, the title bar and the bottom bar stand still. A drag past the end of any scroll box, or one that starts outside them, MUST NOT reach the page that holds the dashboard. Changing the page starts at the top; closing search and a repaint keep the position. From 900 px the document scrolls.

#### Scenario: Dragging past the end

- **WHEN** the owner keeps pulling at the top or the bottom of a page, long or short, on a phone
- **THEN** the title bar and the bottom bar stay at the edges of the screen and nothing behind the dashboard shows

#### Scenario: Dragging outside the content

- **WHEN** a drag starts on the title bar, the bottom bar, the AI field, the head of search, a sheet or its backdrop
- **THEN** the frame does not move

### Requirement: The title bar stays at the top

On every page and at every width the title bar SHALL stay at the top of the window, opaque and at its full height, above the content and under search, sheets and Settings. The period controls and the load notes scroll with the content. A line under the bar MUST show once the page is more than 4 px down, and never at the top; showing it moves nothing. Keyboard focus MUST NOT end up hidden behind the bar.

#### Scenario: Scrolling a page

- **WHEN** the owner scrolls down on 總覽
- **THEN** the title and the icons stay in place and work, the month row scrolls away, and the line shows under the bar

#### Scenario: Changing the page while scrolled

- **WHEN** the owner changes the page from further down
- **THEN** the new page starts at the top, without the line

#### Scenario: Going back with the keyboard

- **WHEN** the owner presses Shift+Tab on a scrolled page on a wide screen
- **THEN** the focused control is below the bar, not behind it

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
