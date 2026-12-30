## Purpose

Recognising monthly charges from the transactions alone, and noticing when one stops, changes price or begins. The dashboard and the weekly report use one definition.

## Requirements

### Requirement: Qualifying charges

Charges SHALL be grouped by merchant key: the name without trailing digits, spaces and `#*-`, at most 20 characters. A key qualifies when three consecutive charges since 2025-10-01 lie within 5% of their median with 26 to 35 days between them. Yearly and variable charges MUST NOT be reported.

#### Scenario: Stable monthly charge

- **WHEN** a merchant charges 390 on the 5th of three consecutive months
- **THEN** it is a subscription

#### Scenario: Irregular visits

- **WHEN** a merchant is visited at uneven intervals
- **THEN** it is not a subscription

### Requirement: Active subscriptions

A subscription SHALL be active while a qualifying triple is among its last six charges and today is no later than the newest charge plus the newest gap plus seven days. Only active, non-dismissed ones MUST feed the dashboard's subscription figures and month-end estimate.

#### Scenario: Charge stops

- **WHEN** a monthly charge is more than seven days overdue
- **THEN** it is no longer active

#### Scenario: Single charge after a long pause

- **WHEN** a stopped subscription is charged once more after 189 days
- **THEN** it is active again at once, and stays so for 196 days without another charge

### Requirement: Weekly change events

For a report week the detector SHALL emit missed when a subscription's deadline passes, price when one charge leaves the 5% band at the usual interval, and new when a key becomes active. Each MUST be emitted only in the week it happens. One that becomes active again is reported as new.

#### Scenario: Price increase

- **WHEN** a 390 subscription charges 450 in its usual week
- **THEN** one price event is emitted and the next 450 emits none

### Requirement: Dismissal

忽略 SHALL store the merchant key under `訂閱忽略` in `META`, after which it is not a subscription anywhere. Repeating it MUST change nothing.

#### Scenario: Dismiss a false positive

- **WHEN** the owner taps 忽略 for a merchant
- **THEN** it disappears from later reports, subscription figures and the estimate

### Requirement: Identical rule in page and server

The page SHALL carry a copy of the detector, since it recomputes after each edit. The offline gate MUST fail when the copies differ.

#### Scenario: Only one copy changed

- **WHEN** the server detector is edited and the page copy is not
- **THEN** the gate fails
