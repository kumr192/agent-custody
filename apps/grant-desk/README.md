# Grant desk

A support agent holds a signed grant: customer lookup and refunds, not payouts. Refunds are at most £1,000, and only for a customer the gateway looks up itself. You try a call. The call is checked before the stand-in payments API runs. Allowed or refused, it leaves a signed receipt, and the page verifies that receipt with the gateway's public key.

The customers and the payments API are sample data in this process. The grant, the Cedar decision, and the signature come from `@agent-custody/receipts`. The signing key is created when the desk starts. A restart starts a new key and a new log.

```bash
cd apps/grant-desk
npm install
npm run smoke
npm run dev
```

Open the printed local address. `npm run build` then `npm start` runs the production server.
