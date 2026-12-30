## Purpose

The dashboard page as a whole: how it is served, its header, its tabs, and the states every view shares.

## Requirements

### Requirement: Private full-page Web App

The dashboard SHALL be served by `doGet` as one page, `ToolPanel.html`, running as the deploying user and accessible only to that user. The page MUST receive today's date in Asia/Taipei and the spreadsheet URL from the server.

#### Scenario: Owner opens the deployed URL

- **WHEN** the owner opens the Web App URL
- **THEN** the page loads and renders their transactions

#### Scenario: Clock comes from the server

- **WHEN** the browser is in another time zone
- **THEN** the current month and day are those of Asia/Taipei

### Requirement: Three tabs

The page SHALL offer the tabs `總覽`, `趨勢` and `待記帳`, opening on 總覽. Switching tabs MUST collapse open category, project and day details. There MUST be no 分析, 類別, 項目 or TAG tab.

#### Scenario: Switching tabs

- **WHEN** the owner switches from 總覽 with a category open to 趨勢 and back
- **THEN** 總覽 shows with every category collapsed

#### Scenario: Pending count on the tab

- **WHEN** the full history is loaded and unposted rows exist
- **THEN** the 待記帳 tab shows how many there are, whatever their dates

### Requirement: Persistent header controls

The header SHALL show the title, the spreadsheet link, the settings button, the `＋ 新增` button and the search field on every tab. The search field MUST stay mounted while the page re-renders.

#### Scenario: Header on every tab

- **WHEN** the owner moves between tabs
- **THEN** the header controls remain available

### Requirement: Loading and error states

The page SHALL show a loading message until the first data arrives. If the first load fails it MUST show the error and ask for a reload, never an empty dashboard.

#### Scenario: First load fails

- **WHEN** the server call fails on boot
- **THEN** the page shows 載入失敗 with the message
