# Receipt by email

The order page has **Envoyer au client (WhatsApp + e-mail)**.

- **Without setup**: it opens your own email app with a ready message (receipt link) to the client, and WhatsApp with the receipt message. You press Send.
- **Automatic (PDF attached)**: set these environment variables on Hostinger (Websites → the app → Environment variables), then redeploy. Never put them in the repository or in chat.

| Variable | Example |
|---|---|
| `SMTP_HOST` | `smtp.hostinger.com` (Hostinger mailbox) or `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | the mailbox address |
| `SMTP_PASS` | its password (Gmail: an *app password*, needs 2-step verification) |
| `SMTP_FROM` | optional, e.g. `COSTUM TAILOR <contact@…>` |
