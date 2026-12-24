# Privacy

Black Ticket is software you install on your own server. There is no service behind
it: **the maintainer receives nothing from your installation** unless you send it
yourself, and it has no usage statistics, no tracking and no advertising.

So there are two different answers to "who is responsible for my data?":

| | Responsible |
|---|---|
| Everything inside an installation | The organisation that runs it. In the terms of the GDPR, it is the controller |
| Contributions to the project on GitHub | See [the last section](#contributions) |

If your employer or a client runs the Black Ticket you use, ask them for their privacy
notice. If you run it, there is a sample text to start yours from:
[in English for the GDPR](docs/privacy-notice-template.md) and
[in Turkish for the KVKK](docs/privacy-notice-template.tr.md). Yours can be
[published in the application](docs/admin-guide.md#privacy-notice).

This page describes what the software does. It is not legal advice.

---

## What an installation stores

Everything is in the installation's own PostgreSQL database.

| Data | What it consists of |
|---|---|
| Accounts | Username, full name, e-mail address, role, group labels, dashboard layout; with single sign-on or directory sync, the person's id at the identity provider |
| Sign-in security | A hash of the password and of earlier ones, the two-factor seed (encrypted), hashes of the recovery codes, the last sign-in time and address |
| Sessions and sign-in attempts | IP address, browser identification, time, number of failures |
| Audit trail | Who did what and when, from which IP address and browser, and the values before and after |
| Work records | Cases, tasks, notes and the names of the people who wrote, took and closed them |
| Notifications and e-mail log | Recipient, subject, time and result. The text of an e-mail is deleted once it is sent |

**Cases and alerts can hold personal data of other people:** e-mail addresses,
usernames, IP addresses and whatever a SIEM puts into an alert, which is stored as it
arrived. What goes in is decided by the systems connected to it and the analysts.

The server's log also has the IP address, browser identification and address of each
request. Passwords, two-factor codes and access tokens are left out of it.

### In the browser

No tracking cookies and nothing from other sites; the page is not allowed to load
anything from them. What is kept:

| What | Where | Until |
|---|---|---|
| The session | Session storage | The tab is closed or the user signs out |
| Colour theme, folded sidebar | Local storage | The browser's data is cleared |
| A cookie that ties a single sign-on to the browser it started in | Cookie, only with single sign-on | The sign-in is finished, ten minutes at most |

## What leaves the server

Nothing, until an administrator turns on one of these:

| Feature | Goes to | What |
|---|---|---|
| Single sign-on | Your identity provider | The sign-in itself; the name, address and groups come back |
| E-mail | Your mail server or Microsoft 365 | Recipient's name and address, the number, title and severity of the case and what happened; for a mention also who wrote it. Never the text of a note |
| Teams channel | Microsoft Teams | The number, title and severity of a case and what happened |

For a case marked TLP:RED the messages leave out the title and all details. They give
its number, what happened and, for a mention, who wrote it.

One thing goes out from the analyst's browser and not from the server: when an analyst
chooses to **look an indicator up** with an outside service such as VirusTotal, that
service receives the indicator and sees the browser's IP address. It is not offered for
internal addresses, for the organisation's own domains or where TLP:RED or PAP:RED
forbids it. An administrator can switch every service off.

> **Releases before v1.2.0** made two further connections during an update: the database
> tool reported its version, the platform and an id of the installation to its maker
> (`checkpoint.prisma.io`), and npm asked whether there was a newer npm
> (`registry.npmjs.org`), where the server could reach them. Neither contained accounts,
> cases or alerts. Both are switched off in the images from v1.2.0 on.

## How long it is kept

| Data | Default |
|---|---|
| Unfinished single sign-ons | 7 days |
| Ended sessions | 30 days |
| Notifications that were read | 90 days |
| E-mail log | 90 days |
| Addresses an account signed in from | 90 days after the last sign-in |
| Teams messages | Until delivered; 30 days if they could not be |
| Deleted accounts and cases | Until the organisation sets a limit |
| Cases, alerts, audit trail | Until the organisation removes them |
| Server log | As the server is set up |
| Backups | 30 days, set by `BACKUP_KEEP_DAYS` |

The [administrator guide](docs/admin-guide.md#13-data-retention) says how to change
these.

## Requests from the people concerned

Whoever runs the installation answers them. What the software offers for it:

- **Access:** the audit trail can be filtered by person, and cases searched. There is no
  button that exports everything about one person.
- **Correction:** an administrator can change an account's name and address.
- **Deletion:** a deleted account can no longer sign in and disappears from the lists. If
  it appears in cases or in the audit trail, its record stays, because they have to be
  able to say who did something. The audit trail cannot be changed from the application;
  shortening it is [a separate, deliberate step](docs/admin-guide.md#the-audit-trail-is-a-separate-matter).

A single alert cannot be deleted. The clean-up for demo data on the `System Health` screen
removes all of them, together with every case.

## How it is protected

Encryption, roles, the audit trail and what was not tested are described in the
[security assessment](docs/security-assessment.md).

## Contributions

Issues, pull requests and comments are public and handled by GitHub under
[its own privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
Signing the [contributor agreement](CLA.md) records your GitHub username and id, the
comment, the pull request and the time in this repository, publicly, for as long as the
contribution is used.

Reach the maintainer through the links on
[their GitHub profile](https://github.com/MusabPalaz).

*Last changed on 24 December 2026. Earlier versions are in the
[history of this file](https://github.com/MusabPalaz/BlackTicket/commits/main/PRIVACY.md).*
