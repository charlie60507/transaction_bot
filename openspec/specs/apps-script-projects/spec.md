## Purpose

How the repository maps to Apps Script projects, how they share code, and what must pass before either is deployed.

## Requirements

### Requirement: Two projects, one folder each

The repository SHALL hold two Apps Script projects: `sidebar/` with the dashboard, the import and the `Ledger` library, and `linebot/` with the LINE webhook. Each folder has its own clasp config, and the root MUST have none, so a push from the root cannot reach a project.

#### Scenario: Clasp at the root

- **WHEN** someone runs `clasp push` in the repository root
- **THEN** it finds no project and pushes nothing

#### Scenario: One copy of each file

- **WHEN** the import code is searched for
- **THEN** it exists only in `sidebar/`

### Requirement: LINE uses the dashboard code

`linebot/` SHALL reach transactions only through public functions of the `Ledger` library, which follows the latest `sidebar/` push. Every `Ledger` call MUST resolve to an existing public function.

#### Scenario: Library function renamed

- **WHEN** a function used by `linebot/` is renamed in `sidebar/`
- **THEN** the gate fails before either project is deployed

### Requirement: Gated push to deploy

A push to `main` SHALL deploy only the project whose folder changed, after its offline checks pass, to a pinned deployment id. A `sidebar/` deploy MUST also pass the `linebot/` checks. Credentials are never printed.

#### Scenario: Failing check

- **WHEN** a check fails on `main`
- **THEN** nothing is pushed to Apps Script

#### Scenario: LINE-only change

- **WHEN** only `linebot/` changes
- **THEN** the dashboard is not redeployed

### Requirement: Explicit spreadsheet and scopes

Both projects SHALL open the spreadsheet by its configured id rather than as the active spreadsheet, since a Web App and a library have none. The dashboard manifest MUST pin its OAuth scopes.

#### Scenario: Library call from LINE

- **WHEN** the webhook writes a row through the library
- **THEN** the row lands in the configured spreadsheet

### Requirement: Public consent pages

Only `site/`, with the home page and privacy policy that the OAuth consent screen links to, SHALL be published to GitHub Pages.

#### Scenario: Site published

- **WHEN** `site/` changes on `main`
- **THEN** the two pages are published and no other repository file is
