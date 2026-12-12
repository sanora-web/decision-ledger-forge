# Privacy Policy — Decision Ledger (Forge app for Jira)

Last updated: December 12, 2026

Decision Ledger is a Forge app built by Sanora Web (contact: boeilosan@naver.com).

## What the app accesses
- Jira issues and projects on the site where it is installed (scopes `read:jira-work`, `write:jira-work`), so it can find past decisions and link new ones to issues.
- Forge app storage (`storage:app`), where recorded decisions and pending drafts are kept.

## Where data goes
- All data stays inside Atlassian's Forge platform for the site that installed the app.
- The app has no external egress permissions. It does not send data to Sanora Web or any third-party server, and it does not use analytics or tracking.
- When a site admin enables the app's MCP tools, MCP clients the admin authorizes can call those tools through Atlassian's own MCP endpoint, using Atlassian's OAuth consent.

## Personal data
The app does not collect personal data beyond what is already in Jira content it reads (for example, the account ID of the person recording a decision).

## Retention and deletion
Stored decisions live in the app's Forge storage. Uninstalling the app removes its storage according to Atlassian's Forge data retention rules.

## Contact
Questions or deletion requests: boeilosan@naver.com
