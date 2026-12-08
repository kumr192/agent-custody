# Grant desk

A coding agent holds a signed grant: `Bash` and `Read`, not `WebFetch`. The Cedar policy forbids a force push, `terraform destroy`, and `rm -rf` on `~` or `/`. You try a call. The call is checked before the stand-in runs. Allowed or refused, it leaves a signed receipt, and the page verifies that receipt with the gateway's public key.

Nothing here moves money. The shell is a stand-in in this process: a denied command is not run, and an allowed command is recorded and not run on this machine either. The grant, the Cedar decision, and the signature come from `@agent-custody/receipts`. The signing key is created when the desk starts. A restart starts a new key and a new log.

```bash
cd apps/grant-desk
npm install
npm run smoke
npm run dev
```

Open the printed local address. `npm run build` then `npm start` runs the production server.
