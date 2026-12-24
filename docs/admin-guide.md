# Black Ticket — Administrator Guide

This guide is for those who use the `Administration` section. Day-to-day case work
is covered in the [analyst guide](analyst-guide.md).

Screen labels are quoted `like this`.

---

## 1. Roles

| Role | What it does |
|---|---|
| **ADMIN** | Everything: accounts, roles, API keys, system settings, deleting cases |
| **SOC_LEAD** | Analyst rights + assigning/closing any case, ignoring and restoring alerts, the audit log, taxonomy (categories, playbooks, whitelist) |
| **ANALYST** | Opening cases, updating/closing their own cases, self-assignment, managing tasks and indicators, opening cases from alerts and merging alerts into cases |
| **READ_ONLY** | Read only: cases, alerts, dashboard |

Two rules are not negotiable, and no screen can bend them:

- The **last active administrator** cannot be disabled, deleted or demoted.
- The **recovery account** (`break-glass`) can never be deleted, disabled or have
  its role changed — not even by directory sync.

---

## 2. Account management (`Accounts`)

### Creating a single account
You set the username, the full name and **the password**. The password goes through
a strength check: length alone is not enough, and passwords resembling the account's
own details are refused (such as `admin2026` for the user `admin`). The user must
change the password at first sign-in.

If an organisation domain is configured, the e-mail address is derived from the
username.

### Bulk import
Hundreds of accounts can be created from a CSV file.

- **A dry run is the default.** You check first with `Check without importing`; the
  `Import for real` button only becomes active after the check has run.
- **Rows are processed independently.** In an 800-row file one broken row does not
  cancel the other 799; each row gets its own result with its row number.
- A temporary password is generated for every account, and changing it at first
  sign-in is mandatory.

### Account lifecycle
- **`Disable`** — closes the account and ends its sessions. The records stay.
- **`Reset password`** — generates a temporary password and shows it to you; you
  pass it on to the user. Changing it at first sign-in is mandatory.
- **`Unlock sign-in`** — appears while wrong attempts have locked someone out, and
  ends the lock early. Five wrong attempts lock one address out of one account for
  15 minutes. Fifty from any number of addresses lock the account itself, except
  for addresses its owner has signed in from in the last 90 days; the list then
  shows it as `LOCKED`. Neither ends an open session. Wrong passwords never lock
  the recovery account as a whole.
- **`Reset 2FA`** — for when the user loses their phone. They need to set it up again.
- **`Force logout`** — revokes all of their sessions.
- **`Delete…`** — soft delete. An account with open cases cannot be deleted; hand
  the work over first. For bulk deletion you confirm by typing how many accounts
  will be affected.

Accounts are never really removed from the database, because cases refer to the
people who opened and took them; this keeps the history from being orphaned.

---

## 3. Organisation domain (`Organisation Domain`)

You enter the organisation's e-mail domain. From the moment it is saved, every
account — created by hand, imported from CSV, or arriving through SSO or SCIM —
must be in that domain. Then **lock** it, so the domain cannot be changed through
the normal form.

If the organisation uses more than one mail domain (for example several domains
on the same Entra tenant), add the others under **`Additional Domains`**. Every
listed domain is accepted exactly like the primary one, including for SSO, so a
single tenant-wide SSO configuration covers all of them. Addresses derived from a
bare username (CSV rows without an e-mail column) always use the primary domain.
Additional domains can be added or removed only while the policy is unlocked.
No new account can be created in a removed domain; existing accounts there keep
signing in with a local password, but single sign-on checks the domain on every
sign-in and refuses them.

Unlocking is a separate operation: it asks for **an administrator password** and is
written to the audit log with its reason. While SSO is on, the account to do this is
the recovery account; if an account without a local password tries, the screen
directs it to the recovery account.

The sender address for outbound mail must also be inside one of these domains.

---

## 4. Single sign-on (`Single Sign-On`)

SSO is **a feature you switch on and off**, not a mode of the product. While it is
off, nothing on this screen has any effect and the system works with local accounts
as before.

**Setup order:**

1. Register an application with the identity provider, and register the address
   shown on screen as its `Redirect URI`.
2. Fill in `Issuer`, `Client id` and `Client secret`, and press **`Save provider`**.
   Saving is not enabling.
3. Confirm the provider answers with **`Test connection`**.
4. Map directory groups to roles under `Role Mapping`. Order matters: the **first**
   group the user belongs to wins.
5. The `Unmapped users` field says what someone who matches no group gets. The
   default is **to refuse the sign-in** — so that renaming a group never hands out
   access silently.
6. At the bottom, **`Enable single sign-on`**.

The screen **refuses to enable SSO if there is no active recovery account.** Otherwise
a wrong issuer, an expired client secret or an outage at the provider would leave a
system nobody can sign in to and nobody can roll back.

**Existing accounts.** On someone's first SSO sign-in, an account that already exists
here (made by hand, by CSV or by SCIM) is matched to them by e-mail address. Three
cases are refused, each written to the audit log with its reason:

- **The recovery account** is never reached through SSO, whatever address the
  provider sends. It signs in with its own password only.
- **An account already linked to another identity at the same provider**
  (`LINKED_TO_OTHER_IDENTITY`). Usually a directory account that was deleted and
  recreated; it is not moved to the new identity automatically.
- **An address the provider says it has not verified** (`EMAIL_NOT_VERIFIED`). In
  Keycloak, mark the user's e-mail as verified, or turn on e-mail verification for
  the realm. Entra sends no verification claim and is not affected.

A sign-in also has to finish in the browser it started in. Someone who copies the
link halfway through and opens it elsewhere is asked to start again.

> **Keep the recovery account's password outside this system, somewhere your team
> can reach.** Unlocking the domain needs it too.

### Automatic account creation and removal (SCIM)

Signing in **creates** an account but never **closes** one: someone who leaves simply
stops signing in, and their account stays. SCIM closes that gap.

- Point your identity provider at `<server>/api/v1/scim/v2`.
- On the `API Keys` screen, create a key with the purpose
  **`Provision accounts (SCIM directory sync)`** and give it as the secret token.
- When the directory deactivates someone, the system closes the account and ends
  its sessions.

SCIM **closes, it does not delete** — cases record who reported and who took them,
and deleting the person would orphan that history.

Four things the directory cannot do: take over (or even see) the recovery account,
demote the last administrator, reopen an account that was closed here, and change
the address of a local account. It can reopen only accounts it closed itself.

---

## 5. API keys (`API Keys`)

A key's **purpose is fixed when it is created** and cannot be widened later:

- **`Submit alerts (SIEM / EDR)`** — can only submit alerts.
- **`Provision accounts (SCIM directory sync)`** — can only create and close accounts.

Neither can do the other's job; a leaked integration token is one problem, not two.

The full value of a key is shown **once**, when it is created. A lost key cannot be
recovered; it is replaced with a new one.

- **`revoke`** stops the key immediately and leaves it in the list.
- **`delete`** removes it permanently, and only appears once the key is revoked or
  expired — tidying up should never cut off a live integration. Alerts that came in
  with a deleted key remain, but which key they came with is lost.

SCIM keys are sent in the `Authorization: Bearer` header; Microsoft Entra does not
allow changing it. The system accepts both forms.

---

## 6. Outbound e-mail

The application has no mail server of its own. You provide a mailbox in your own
domain, and everything goes out from that address.

**`Outbound Mail Settings`** at the bottom of the `Organisation Domain` screen:

- **SMTP** — for any provider that allows password authentication. The connection
  has to be encrypted: a server that offers neither implicit TLS nor STARTTLS is
  refused, because the mailbox password would cross the network readable.
- **Microsoft Graph** — for Microsoft 365. M365 turns SMTP authentication off by
  default; on those tenants SMTP does not work however correct the password is.
  Graph needs the **`Mail.Send`** permission on the app registration, with admin
  consent.
- **`Test connection`** tests the credentials; **`Send test to me`** tests the whole
  path.
- Sending stays off until you press **`Turn on`**.

Events that trigger e-mail: a case being assigned to **someone else**, a person being
mentioned in a case note, the reminder on a case put on hold, and a case breaching its
SLA. For a **TLP:RED** case the message gives only the case number, not its title or
severity. Nothing about passwords or 2FA is ever sent — with SSO those
belong to the identity provider, and the application never even sees them.

Messages are queued, never sent while someone waits. A slow or unreachable mail
server cannot slow down or fail a case assignment. The `Recent Messages` table shows
what was sent and what happened to it, for 90 days.

> **The `Mail.Send` application permission reaches every mailbox in the tenant.**
> That is why the sender address is fixed in the configuration. We recommend
> narrowing it to a single mailbox in Exchange with `ApplicationAccessPolicy`.

### Microsoft Teams channel

E-mail reaches a person; a Teams channel reaches the whole shift. The
**`Microsoft Teams Channel`** card is on the same screen, below the mail settings.

1. In Teams, open the menu of the channel, choose **Workflows** and add one that posts
   to the channel when a webhook request is received. Teams gives you an address.
2. Paste it into `Workflow address`, tick what should be posted and press
   **`Save and turn on`**.
3. Press **`Send test message`** and check that it appears in the channel.

The channel can be told when a high or critical case is opened, a case misses its SLA
target, the alert queue is backing up, or the reminder on a case on hold is due. For a
**TLP:RED** case only the case number is posted. SLA and queue messages follow the
notification switch under `SLA Monitoring`.

- No app registration or tenant-wide permission is needed; the address can only post
  to that one channel. Anyone who has it can do the same, so it is stored encrypted,
  never shown again and left out of the audit log. If it leaks, delete the workflow in
  Teams and paste the address of a new one.
- Only addresses served by Microsoft are accepted (`*.api.powerplatform.com`,
  `*.logic.azure.com`, `*.webhook.office.com`). If the server's outgoing traffic is
  filtered, allow the host in your address on port 443.
- Teams workflows belong to the person who made them and stop when that account is
  closed. Add a second owner to the workflow.
- Messages are queued and retried up to five times. Waiting and failed messages, and
  the last error, show on the card.

---

## 7. System settings (`System Settings`)

### Categories
The `slug` is the permanent identifier (lower case, hyphenated) and every case
stores it; the `name` is the label shown on screen and can be changed freely.
Categories are hidden, never deleted — so that past cases do not lose their
category.

### SLA targets
Two durations per severity: first response and resolution. Stored in minutes; the
hours/days next to the fields are the same number, just easier to read.

**Changing a target does not rewrite the due dates of existing cases.** The record
keeps showing what was promised on the day.

### SLA monitoring
Separate from the targets: the targets state the durations; this switch states
whether anyone is measured against them at all. In a team that does not work to an
SLA, monitoring left on raises a notification for every late case, and the bell
loses its meaning.

### Privacy notice

Your organisation's own text about the data in this system, for the people who use it.
There is one file per language, English and Turkish: a PDF up to 5 MB, or Markdown
(`.md`, saved as UTF-8) up to 256 KB. Word files are not accepted; save them as PDF.

1. `Upload` the file. It is a draft: nobody else sees it.
2. Check it with `Preview`, or `Download` for a PDF.
3. `Publish`. A `Privacy notice` link appears on the sign-in screen and, for everybody who
   is signed in, in the profile menu at the top right and on the account page. A PDF
   opens in the browser, Markdown on a page of the application.

> **A published notice can be read without signing in**, by anybody who can reach the
> server, because it also covers the sign-in itself. Put nothing confidential in it.

While it is published, a new file replaces the old one at once; `Withdraw` first if you
want to check it. Deleting the last file withdraws the notice. The files are part of the
database backup. The audit trail records every upload with the file's SHA-256, so you can
show later which text was published when; keep the old versions yourself.

To start from, there is a sample for the [GDPR](privacy-notice-template.md) and one in
Turkish for the [KVKK](privacy-notice-template.tr.md). Upload only the notice itself,
not the instructions above it.

---

## 8. Playbooks (`Playbooks`)

Task checklists applied automatically by tag and category. Every task carries a
**question** for the analyst to answer.

Built in: *Standard triage* (every case), *Phishing response*, *EDR/XDR detection*.
You can add new ones and edit existing ones (SOC lead rights are enough).

Deleting a playbook does not delete the tasks created from it: the record is the
task itself, not the template.

---

## 9. Correlation whitelist (`Correlation Whitelist`)

Indicators that should never link cases together: the organisation's own egress IP
range, `*.microsoft.com` and the like. You can write a CIDR range, a wildcard or an
exact value as the pattern.

Adding something here silences its correlation; the indicator is still recorded, it
just does not create links. Noise makes a correlation engine useless, which is why
this screen matters.

---

## 10. IOC lookups (`IOC Lookups`)

The outside services an analyst can check an indicator with — VirusTotal, IBM
X-Force Exchange, AbuseIPDB, AlienVault OTX, Shodan and urlscan.io out of the box.
Analysts open them from the small search button next to an indicator, or by
right-clicking the indicator, on a case's `Observables` tab, the global
`Observables` search, the alert queue and the new-case radar.

Each service has one address per indicator type, with `{value}` where the
indicator goes (`https://` only). Untick a service to stop offering it, add your
own, or restore the defaults.

Only lookups that make sense are offered:

- Outside services take IP addresses, domains, URLs, e-mail addresses and hashes —
  never hostnames, usernames, file names, registry keys, mutexes or user agents.
- Internal indicators are never offered to them: private and reserved addresses
  (10/8, 172.16/12, 192.168/16, loopback, link-local, CGNAT, documentation ranges,
  their IPv6 equivalents), internal names (`.local`, `.lan`, `.internal`, `.corp`,
  `.home.arpa`, names without a domain) and the organisation's own domains from
  `Organisation Domain`. URLs and e-mail addresses are judged by their host.
- A service is offered only for the types it has an address for, so an
  address-only service such as AbuseIPDB or Shodan never appears for a domain.

When nothing is left for an indicator, it shows no lookup button at all.

**In-house tools.** Tick `In-house tool` for a service inside your network — a CMDB,
IPAM or SIEM search. It may use `http://`, can take every indicator type, is offered
for internal addresses and names, and is not held back by PAP:RED or TLP:RED,
because nothing leaves the network.

A lookup is a link opened from the analyst's browser: the server needs no internet
access and holds no API keys for these services. It does send the indicator to the
service, so for a **PAP:RED** case or a **TLP:RED** indicator the menu offers no
outside service and says why.

---

## 11. Audit trail (`Audit Trail`)

Who did what, when, and from which IP. Filterable by person, action, entity and date.

**The audit trail is append-only at database level.** Updates and deletes are blocked
by a rule — in the database itself, not through the application. In the Docker
deployment the application also connects with a database role that has no right to
change, delete or truncate the trail. This is also why users are soft-deleted
rather than really deleted.

---

## 12. System health (`System Health`)

Database size, row counts per table, and maintenance operations. The clean-up
function here **deletes every case, alert and indicator**, and keeps the people and
the configuration. It is for clearing an installation of demo data before real use.

---

## 13. Data retention

The system clears operational leftovers by itself at 4 a.m. every night. How long
each kind of data is kept is a **policy**, not a constant:

| Data | Default | What it is |
|---|---|---|
| Unfinished SSO sign-in attempts | 7 days | Ten-minute credentials; their only purpose is looking into a failed sign-in afterwards |
| Expired / revoked sessions | 30 days | Tokens that can no longer authenticate anyway. **A live session is never closed** |
| Read notifications | 90 days | Unread ones are never touched |
| Outbound e-mail log | 90 days | For answering "did it go out?" |
| Soft-deleted accounts and cases | **indefinite** | Off; turning it on is your decision |
| **Audit Trail** | **indefinite** | See below |

The first four are safe to clear: none of them is visible in the interface, none of
them is evidence.

The last two are **off** by default on purpose. In this system, soft deletion already
means "invisible", and a case carries the record of an investigation; turning that
into permanent deletion on a timer is the organisation's decision, not the product's
default.

Turning it on does not remove every deleted account. One that opened a case, wrote a
note or appears in the audit trail is part of a record that is kept, and the record
has to be able to say who it was; that account stays, invisible and unable to sign in.
What goes is accounts that were created or imported and never used. The same holds for
the manual clean-up on the `System Health` screen, and both show the number that will
really go.

### The audit trail is a separate matter

The audit trail is **append-only at database level**, and that affects retention too:
a delete request from the application **does not fail — it silently deletes
nothing**. So a setting like "keep the audit trail for 2 years" does not make the
application delete anything — deliberately.

Pruning the audit trail is a separate, privileged operation; it needs a database role
that owns the table (the application's own user cannot and should not do this):

```powershell
# Dry run first: writes the archive, deletes nothing from the trail
./packages/api/scripts/maintenance/audit-archive.ps1 -OlderThanDays 730 -ArchiveDir D:/archives

# Actually delete
./packages/api/scripts/maintenance/audit-archive.ps1 -OlderThanDays 730 -ArchiveDir D:/archives -Confirm
```

In order, the script exports the entries to a JSONL file, compares the row count
with the table, switches the rule off, deletes and **switches it back on** inside a
single transaction, and writes what it did into the trail itself. If anything goes
wrong in between, the rollback puts the rule back — the trail never stays writable
because of a maintenance script that stopped halfway.

With the `-Database` parameter you can target a restored copy and rehearse. Do.

> **Archive files are evidence.** Keep them where the database dumps are, under the
> same access control.

**How long should you keep it?** That is a legal question, not a technical one:
whatever GDPR, KVKK, ISO 27001 or your sector's regulation says. The product does not
guess that number on your behalf.

What personal data the application holds, and what of it leaves the server, is listed in
[PRIVACY.md](../PRIVACY.md). Your users have to be told as well: there is a sample text
for the [GDPR](privacy-notice-template.md) and, in Turkish, for the
[KVKK](privacy-notice-template.tr.md), and yours can be published
[in the application](#privacy-notice).

---

## 14. Backup and restore

The procedure and scripts are in the [README](../README.md#backup-and-restore).

The one thing worth repeating here:

> **A database dump on its own is not a restorable backup.** TOTP seeds, the OIDC
> client secret, the mail password and the Teams workflow address are stored encrypted
> in the database; the key is `TOTP_ENCRYPTION_KEY` in `.env`, and it is not in the
> dump. A restore without the key gives a system where everyone's 2FA is broken, SSO
> cannot authenticate and neither mail nor Teams messages can be sent. Keep the key **separate** from the dumps.

**Test** a restore from time to time. An untested backup is not a backup.

---

## 15. Operations checklist

**Weekly**
- `System Health`: is the database growing as expected?
- `Audit Trail`: any unexpected role changes, unlocks, key creation?
- `Outbound Mail` → `Recent Messages`: have failed sends piled up?
- `API Keys`: any keys no longer in use? Revoke first, then delete.

**Monthly**
- A restore rehearsal from backup (into a separate database).
- `Accounts`: are the accounts of people who left closed? With SCIM this should
  happen by itself; without it, check by hand.
- Can the recovery account's password still be reached?

**After a change**
- If the identity provider settings changed: `Test connection` **and** a real sign-in
  in a private window. After changing SSO settings, do not close the tab you have
  open; it is the easiest way to undo a wrong setting.
- If the mail settings changed: `Send test to me`.
- If the Teams workflow changed: `Send test message`.
