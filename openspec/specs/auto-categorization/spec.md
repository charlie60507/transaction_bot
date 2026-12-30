## Purpose

Giving imported card charges a category from the owner's rules first, and from Gemini only for what the rules do not cover.

## Requirements

### Requirement: Fill blank categories only

The import SHALL categorise only rows whose K is blank and whose type is not 轉帳, using the keyword rules first. It MUST NOT overwrite a category.

#### Scenario: Owner already categorised

- **WHEN** a row has a category in K
- **THEN** it is unchanged

#### Scenario: Transfer

- **WHEN** an imported transfer has no category
- **THEN** it stays uncategorised for the owner to decide

### Requirement: Gemini fallback fails open

Merchants without a rule SHALL be sent to Gemini together with the category list. An answer outside the list MUST be ignored. If the call fails, the rows are still imported without a category.

#### Scenario: Gemini unavailable

- **WHEN** the Gemini call fails
- **THEN** the import completes and the rows are 未分類

### Requirement: Learned rules

A category learned from Gemini SHALL be appended to the keyword rules after the last rule, without duplicates. Merchants of the same category that share a prefix of at least two characters MUST be learned as that prefix.

#### Scenario: Branches of one chain

- **WHEN** 全聯信義店 and 全聯大安店 are both classified as 超市
- **THEN** one rule for their common prefix is added
