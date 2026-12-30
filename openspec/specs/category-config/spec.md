## Purpose

The `META` sheet, the shared configuration read by the dashboard, the import and the LINE bot: keyword rules, categories, accounts, projects, the baseline and ignored subscriptions.

## Requirements

### Requirement: META column layout

`META` SHALL hold A 交易關鍵字, B 種類, D 種類清單, G 帳戶清單, H 專案類別, I 專案起始月, J 日常比較對象 and 訂閱忽略, which is found by its header and normally in K. Column E, the retired TAG清單, MUST stay in place and is never read, because removing it would shift the rest.

#### Scenario: Independent columns

- **WHEN** a keyword rule is appended to A:B
- **THEN** categories, accounts, projects and ignored subscriptions are unchanged

#### Scenario: Foreign header

- **WHEN** a setting's column already carries another header
- **THEN** the write fails and changes nothing

### Requirement: Category list

D 種類清單 SHALL be the only list of valid categories, in the owner's order. Pickers, imports, LINE entries and Gemini results MUST use it. Reordering accepts only a permutation of the stored list and keeps its spelling.

#### Scenario: List changed elsewhere

- **WHEN** a reorder is sent from a page whose list is out of date
- **THEN** it is refused and nothing is written

### Requirement: Account list

G 帳戶清單 SHALL hold accounts in the owner's order. Reading MUST trim names and drop case-insensitive duplicates. Adding appends after the last account and never creates a transaction.

#### Scenario: Add an account

- **WHEN** an account is added in settings
- **THEN** it is appended to G and `Transactions` is unchanged

### Requirement: Projects and baseline

H and I SHALL pair each project category with its `YYYY-MM` start month, stored as text. J MUST hold the baseline mode in J2 and the budget in J3. A pair with an invalid month is ignored, and without a valid budget the median applies.

#### Scenario: Missing headers

- **WHEN** H, I and J are empty
- **THEN** there are no projects and the baseline is the median

### Requirement: Keyword rules

A:B SHALL map keywords to categories. A match MUST ignore case and find the keyword anywhere in the merchant, and the longest matching keyword wins.

#### Scenario: Two rules match

- **WHEN** `UBER` maps to 交通 and `UBER EATS` to 飲食, and the merchant is Uber Eats Taipei
- **THEN** the category is 飲食
