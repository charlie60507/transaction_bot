# cards_transaction_bot

A personal credit-card transaction tracker: a Gmail auto-record + auto-classify
bot and a dark-theme web dashboard, both Google Apps Script bound to one Google
Sheet (the single source of truth) and deployed via `clasp` as a Web App.

## Ticketing — GitHub Issues

Tickets are **GitHub Issues** on `charlie60507/transaction_bot`; use `gh issue`.
See the GitHub section below for the personal/company auth split that makes `gh`
work here.

Longer-form records that outlive one ticket live in `docs/` as plain Markdown
(e.g. `docs/engineer-note-issue-<n>.md`, `docs/plan-*.md`).

## GitHub — PERSONAL account only

This repo is `charlie60507/transaction_bot`, on the user's **personal** GitHub. But
`gh` on this machine is authenticated as the **company** account
(`charlie-yang-gogox`, via a `GITHUB_TOKEN` env var), which gets **403** on this
repo's secrets and settings.

The fix is already in place: `.claude/settings.local.json` sets `env.GH_TOKEN` to a
personal PAT, and `GH_TOKEN` outranks `GITHUB_TOKEN` in `gh`'s resolution order — so
plain `gh` commands in this project run as `charlie60507` with no `gh auth` switching
and no effect on other repos. Confirm with `gh api user --jq .login` when in doubt.

- **A 401 on every `gh` call here means the PAT expired**, not a company/personal mixup
  — precedence is absolute, there is no fallback. Replace the value in
  `.claude/settings.local.json`.
- That file holds credentials and is gitignored **twice** (repo `.gitignore` and the
  user's global ignore). Never commit it, never print `env.GH_TOKEN`.

## GitHub Issue Harness

Use the repository's GitHub Issue Harness for issue-to-PR work. Its configuration
lives in `.harness/github-harness.yaml`; do not add a second ticket-routing profile.

## UI changes — preview first

Any change to what the dashboard looks like or how it is operated (layout, navigation, controls,
interaction patterns, copy on screen) gets an **interactive artifact preview before any code,
issue or PR**. The owner approves the preview; only then is the issue written or the code changed.
A pure logic or data change with no visible effect is exempt.

- **The preview is a working mock, not a picture.** Use the dashboard's real tokens (`:root` in
  `sidebar/ToolPanel.html`), real data from the sheet where it matters, and make the key
  interactions actually work (tabs switch, drag reorders). Show both phone and desktop widths:
  the dashboard is used on a phone.
- **Design to current UX conventions, not to "the feature works".** Before drawing, ask how a
  well-made mobile app handles the same job, and prefer that: segmented tabs over stacked
  sections, drag handles over arrow buttons, bottom sheets on phone, inline add rows, quiet
  inline save state over a toast per action. A control that is merely functional is a draft.
- **The approved preview is the spec.** Link it from the issue, and write any interaction detail
  it settles (gestures, default tab, save timing, error recovery) into the issue body so the
  implementer does not have to reverse-engineer the mock.

Why: the category-order feature (#65) shipped exactly as specified, as ↑/↓ buttons in one
stacked Settings modal. It worked and still had to be redesigned (tabs, drag-to-reorder),
because nobody had looked at the interaction before it was built.

## OpenSpec lifecycle

`openspec/specs/` describes what the product does **now**; `openspec/changes/` holds only work that
is not finished. A change is complete when its pull request does all of this:

1. **Tasks are truthful.** Tick a task only when it was done or observed. An unobserved live check
   stays `[ ]` with an indented `- Disposition (YYYY-MM-DD): …` line: waived (why), superseded (by
   what), or moved to a linked issue.
2. **Canonical specs are synced.** Write the resulting behaviour into `openspec/specs/<capability>/spec.md`,
   and rewrite or delete the requirements it supersedes. A capability shipped without a change is
   added there too. Each requirement says SHALL or MUST, stays within 500 characters and has a scenario.
3. **Provenance is recorded.** `proposal.md` ends with a Provenance section (issue, PR, commits,
   evidence), and `.openspec.yaml` has `schema` and `created`.
4. **The change is archived** to `openspec/changes/archive/YYYY-MM-DD-<name>/`. Archived deltas are
   history and are not edited to match later behaviour.

Never commit an empty change scaffold. Check with:

    node check_openspec.js && node test/openspec_integrity.js
    npx @fission-ai/openspec@1.14.1 validate --all --strict

`.github/workflows/openspec.yml` runs both on every pull request. It is separate from the
`check_sidebar.js` deploy gate and deploys nothing.

## Deploy

The dashboard deploys itself: pushing to `main` with changes under `sidebar/**`
triggers `.github/workflows/deploy-dashboard.yml`, which runs the offline gate
and then `clasp push -f` + `clasp deploy -i <pinned deployment id>`. Shipping is
therefore ONE `git push` — do not also deploy by hand, or the deployment gets a
duplicate version for the same commit.

**This repo holds two Apps Script projects, one per folder.**
- `sidebar/` is the dashboard, the hourly Gmail import and the `Ledger` library
  (`sidebar/line_ledger.js`). It deploys on `sidebar/**` through
  `deploy-dashboard.yml`.
- `linebot/` is the LINE webhook for Charlie-Bot-Channel. Its deploy target is
  the existing `Linebot-response` Apps Script project (its scriptId is in
  `linebot/.clasp.json`; the webhook's pinned deployment id is the
  `DEPLOYMENT_ID` in `.github/workflows/deploy-linebot.yml`). It deploys on
  `linebot/**` through that workflow, which `clasp push`es over the project and
  redeploys the same deployment id, so the webhook URL never changes. The
  deploy job skips itself if either id is ever a `REPLACE_WITH_*` placeholder.

Each folder has its own `.clasp.json`, and **`clasp` runs from the folder of the
project being changed** — never from the root, which has no clasp config. The two
path filters are disjoint, so deploying one project never redeploys the other.
The root used to carry its own `.clasp.json` (the retired standalone project)
plus a frozen copy of `cards_transaction_bot.js` kept as a rollback snapshot —
and one `clasp push` from the root would have shipped that snapshot to the old
project. The snapshot had also decayed past being one: it predated
`parseFubonTransfer_` entirely, so restoring it would have silently undone two
富邦-transfer fixes. **Rollback for the bot is git history** — `git revert` the
bad commit and let the normal push-to-deploy path run — never a second copy of
the file in the tree.

**A `sidebar/` push changes LINE behaviour with no linebot redeploy.** `linebot/`
includes `sidebar/` as the `Ledger` library with `developmentMode: true`, so the
webhook always runs the `sidebar/` code most recently pushed: the write, undo,
account-list, category and Gemini-parse logic, the dashboard's script lock and
its `GEMINI_API_KEY` all live there. This coupling is intended (one `addTxn`,
one lock). Treat a change to `sidebar/line_ledger.js`, `addTxn(fields, held)`,
`deleteTxn(messageId, held)` (both in `sidebar/程式碼.js`) or
`classifyWithGemini_` as a change to the LINE bot too, and keep every
`Ledger.<fn>()` target public (no trailing `_`). The `Ledger.<fn>()` resolution
check runs in `node check_sidebar.js linebot` and in no-argument mode, and the
`sidebar/` deploy gate runs both `node check_sidebar.js sidebar` and
`node check_sidebar.js linebot`, so a sidebar-only deploy that would break the
LINE bot (an unresolved `Ledger.<fn>()` target or a failing `linebot_*`
fixture) is blocked. Still run `node check_sidebar.js` with no argument before
pushing, to catch it before CI does.

**The linebot's secrets live in its own Script Properties**, never in the repo:
`CHANNEL_ACCESS_TOKEN`, `OWNER_USER_ID` and `WEBHOOK_SECRET` (the `?k=` value on
the webhook URL), already set on the `Linebot-response` project. Its runtime state (`evt:*`, `pend:*`, `done:*`) lives there too.
Never print any of them in a log or a workflow.

**Rollback for the LINE bot's cut-over is the backup, not the webhook URL.**
`linebot/` deploys over the `Linebot-response` project's own code, and the code it
replaced was backed up outside the repo to
`~/Documents/transaction-bot-backups/linebot-response-2026-10-05/`. To restore it,
`clasp push -f` from that backup folder, then
`clasp deploy -i <DEPLOYMENT_ID> -d "..."` to the same deployment id the
workflow pins; the webhook URL stays as is. Code rollback within `linebot/` is
still git history, as above.

**The `Deleted` sheet is load-bearing, not an archive.** Dashboard delete
copies the whole `Transactions` row there and then removes it; the bot
concatenates `Deleted` into its dedup index so a deleted auto-row does not
come back on the next 7-day scan. Deleting the tab (or renaming it) treats
it as empty — the run still completes, and anything still inside that window
resurrects. Recovery is moving the row back onto `Transactions`. Do not drop
the sheet to "clean up".

**The gate is `node check_sidebar.js`.** Apps Script has no build step, so a
typo'd `google.script.run` target or a stale `CFG.IDX_*` constant would surface
only in the live dashboard. The script checks that every `.js`/`.json`/inline
`<script>` parses, that every `google.script.run.<fn>()` resolves to a real
server function, and that every `CFG.<KEY>` reference exists. Run it locally
before committing (`node check_sidebar.js` checks both folders and runs their
`test/` fixtures; `node check_sidebar.js sidebar` or `linebot` checks one, which is
what each workflow runs; `CHECK_VERBOSE=1` lists every check); a non-zero exit
blocks the deploy in CI.

Still true, and load-bearing:

- **The deployment id is pinned in the workflow.** The project has several
  deployments; an unpinned `clasp deploy` creates a NEW one and the URL actually
  in use never changes. The live id is also recorded in project memory.
- **The Apps Script credential lives in the `CLASPRC_JSON` repo secret**
  (contents of `~/.clasprc.json`, clasp 3.x `tokens.default` shape). It is a
  Google OAuth refresh token and this repo is PUBLIC — never echo, `cat`, or
  otherwise print that file in a workflow. When the refresh token is revoked the
  deploy step starts failing: re-run `clasp login`, then re-upload the secret.
- **Manual deploy is the fallback** (CI down, or deploying without a commit):

      cd sidebar && clasp push -f && clasp deploy -i <live-deployment-id> -d "..."
      cd linebot && clasp push -f && clasp deploy -i <linebot-deployment-id> -d "..."

- Changing the deploy trigger, the gate, or the pinned deployment id is a
  policy change — ask first.

### Reading server logs

The dashboard script is linked to the standard GCP project `cards-dashboard`,
so its `console.*` output lands in Cloud Logging, and
`sidebar/.clasp.json` carries `"projectId": "cards-dashboard"` for it:

    cd sidebar && clasp logs --simplified          # newest entries
    gcloud logging read 'resource.type="app_script_function"' \
      --project cards-dashboard --account=charlie60507@gmail.com --freshness 1d

Both work with the existing credentials (the clasp token carries `logging.read`).
Only `console.*` output is there: Apps Script does not log per-execution
duration to Cloud Logging. Durations come from `processes.list` in the Apps Script
API, which needs the `script.processes` scope that the clasp token does NOT have.
To time a server function, log it yourself with a greppable tag
(`console.log('[timing] deleteTxn find=' + ms)`), deploy, reproduce, read the
tag, then remove it.

## OAuth consent screen / re-authorization

Both Apps Script projects (the `sidebar/` dashboard and `Linebot-response`) run on the
standard GCP project `cards-dashboard` (number `97308132517`), so they share its OAuth
consent screen ("Card Dashboard", External).

**Why authorizations expired.** While that consent screen is in **Testing**, Google issues
7-day refresh tokens to apps that request more than basic profile scopes, and both projects
request Sheets, Gmail and external_request. On 2026-10-05 every execution in both projects
started failing with "Authorization is required" / "no permission to call
SpreadsheetApp.openById": the hourly Gmail import, the dashboard and the LINE bot were down
for about a day and nothing alerted.

**The fix is to publish the app (In production).** A personal-use app with fewer than 100
users is exempt from verification; it only shows an "unverified app" warning once. The
Branding page needs a home page and a privacy policy, which are published from `site/` by
`.github/workflows/pages.yml` (GitHub Pages, Actions source; only `site/` is published):
- home: `https://charlie60507.github.io/transaction_bot/`
- privacy: `https://charlie60507.github.io/transaction_bot/privacy/`
- authorized domain: `charlie60507.github.io`

**How to re-authorize** (after publishing, or whenever the alert below fires): open each
Apps Script editor (the dashboard project from `sidebar/.clasp.json`, and `Linebot-response`
from `linebot/.clasp.json`), run any function, then on the warning choose Advanced →
continue and accept the scopes. Then confirm the next hourly import logs `Done.` and a LINE
test message is recorded.

**Alert.** Cloud Monitoring in `cards-dashboard` emails the owner when an
`app_script_function` log entry matches an authorization failure ("Authorization is
required", "権限がありません", "沒有呼叫", "do not have permission"; in `jsonPayload.message`
or `textPayload`, any severity, since "Authorization is required" logs at NOTICE):
- alert policy "Apps Script authorization failure":
  `projects/cards-dashboard/alertPolicies/13372403042432458853`
  (log-match condition, at most one notification per 6 hours, auto-close after 1 day);
- notification channel "Owner email (charlie60507@gmail.com)":
  `projects/cards-dashboard/notificationChannels/8209743243183673993`.
Manage both with `--account=charlie60507@gmail.com --project=cards-dashboard`.

## The Sheet — layout and direct data access

The spreadsheet (`CFG.SPREADSHEET_ID`) has exactly three tabs: `Transactions`
(gid `1842423494`), `Deleted` (`110900880`) and `META` (`2135287369`). The legacy
hidden formula dashboards (`_calc`, `_dash`, `Dashboard`, `儀表板`) were deleted on
2026-10-01 together with the TAG column.

**`Transactions` columns** (the header row is the contract):

    A 已記帳 | B 銀行 | C 授權日期時間 | D 卡末四碼 | E 金額_NTD | F 交易內容/商店 |
    G 類別 | H Gmail連結 | I MessageId | J 收支 | K 種類(手動) | L 我的消費 | M 交易 ID

A–K are fixed indices (`CFG.IDX_*`). `我的消費` and `交易 ID` are located by
header name only, so inserting or deleting a column right of K is safe for code.
Nothing left of L may move. `Deleted` mirrors the same columns, so change both
tabs together. The bot writes A–I (its `HEADER` Script Property) plus 收支 (J), `交易 ID`,
and 種類 (K) when it can classify the row.

**`META` columns:** A 交易關鍵字 and B 種類 hold the keyword rules. C 收支. D 種類清單 is the
category list; the picker, the rule dropdown and the Gemini fallback all read it.
**E is empty but must stay.** It was the retired TAG清單, and deleting the column
would shift G. F is a spacer. G 帳戶清單 is fixed at column G (`CFG.META_ACCOUNT_COL`).
H 專案類別 and I 專案起始月 (`YYYY-MM`, stored as text) mark project categories. J 日常比較對象 holds
the baseline mode (J2) and the monthly budget (J3). 訂閱忽略 (normally K) is found by its header and
holds dismissed subscription keys.

Category boundaries (the owner's rules, used for manual and rule classification):
- `汽車` / `重機`: fixed costs of owning a vehicle (insurance, plates, loan, accessories, registration).
- `交通`: per-use costs (charging, fuel, parking, rides).
- `房屋`: one-off home purchases (renovation, design, furniture, appliances, mortgage and home insurance).
- `家居`: recurring household running costs (utilities, internet, phone, laundry, daily goods).

**Access.** Both reads and writes go through the Sheets API as the service account
`sheet-writer@cards-dashboard.iam.gserviceaccount.com`. That account is an Editor
on this spreadsheet only, and it lives in the owner's personal GCP project
`cards-dashboard`, which has the Sheets API enabled. Get a token by impersonating it,
with the narrowest scope that does the job (`spreadsheets.readonly` to read,
`spreadsheets` to write):

    sheet_token() {   # usage: sheet_token spreadsheets.readonly
      gcloud auth print-access-token --account=charlie60507@gmail.com \
        --impersonate-service-account=sheet-writer@cards-dashboard.iam.gserviceaccount.com \
        --scopes="https://www.googleapis.com/auth/$1"
    }

**Reading.** Export a whole tab (`Transactions`, `Deleted` or `META`) as CSV:

    SHEET_ID=$(sed -n "s/.*SPREADSHEET_ID: '\([^']*\)'.*/\1/p" sidebar/程式碼.js)
    TAB=Transactions
    curl -sS --fail -H "Authorization: Bearer $(sheet_token spreadsheets.readonly)" \
      "https://sheets.googleapis.com/v4/spreadsheets/$SHEET_ID/values/$TAB" |
      jq -r '([.values[] | length] | max) as $n
             | .values[] | [range($n) as $i | .[$i] // ""] | @csv'

- Write the output outside the repo; the repo is public.
- The API drops trailing empty cells, so its rows differ in length. The `jq` step pads them.
- Values come back as displayed (`FORMATTED_VALUE`, the default). Add
  `?valueRenderOption=UNFORMATTED_VALUE` for raw numbers.
- Do not read through `docs.google.com` URLs. They depend on the sheet's sharing setting, and
  `gviz/tq?tqx=out:csv` also silently truncates long tabs (it returned 135 of 1,280 rows).

**Writing** uses the same account with `sheet_token spreadsheets`.

- Always pass `--account`. The machine's active gcloud account is the company one.
- Two other credential routes do not work:
  - gcloud's default ADC login is blocked by Google from requesting the `spreadsheets` scope.
  - The clasp token has no Sheets scope.
- Removing the service account from the sheet's share list revokes both reads and writes.

Data-change discipline:
- Locate rows by `交易 ID`, never by row number, because the bot re-sorts the sheet.
- Before writing, check every target cell's current value and abort the whole batch on any mismatch.
- Back up the affected tabs outside the repo first; the repo is public. Backups live in
  `~/Documents/transaction-bot-backups/`.
- Afterwards, re-export and diff cell by cell against the pre-change export.

## Bulk data migrations — how the owner reviews them

Any bulk transformation of the sheet (an import, a remap, a cleanup) is reviewed by the
owner on the ACTUAL rows, never on summary numbers, a sample, or "the rules are in the script".

1. **Show the complete rule set first:** every column's derivation, every exclusion and the full
   category table. Mark each judgment call with ⚠.
2. **Review in small slices** (one month or one batch). Show the real values that will be written,
   grouped as:
   - **A** — confident; listed for a glance.
   - **B** — doubtful; give the concern per row.
   - **C** — several valid handlings; give the options and a recommendation.
3. **Fold each answer into ONE canonical rules file** plus a durable state file outside the session.
4. **Freeze each approved slice** (snapshot + hash). Anything already written to the live sheet is
   final: never re-derive or re-check it unless the owner grants an explicit exception.
5. **Offer to batch** once a few slices pass cleanly, but keep surfacing every medium- or
   low-confidence item for a human decision.
6. **Before the one final write,** run an independent reconciliation that accounts for every
   source record. Then apply the "Data-change discipline" above.

Why: in the Moze → Sheet import, a summary-only plan drew "if you don't list it I can't review
it", a strategy table drew "I meant actual line items each month, grouped A/B/C", and re-checking
already-written months drew "frozen ones don't need re-running". The format that worked reviewed
6,099 records month by month, then in batches, with an independent reconciliation, and ended in
one verified write of 4,069 rows.
