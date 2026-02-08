# Agent Wallet Health Monitor

Multi-wallet tracking service for AI Bounty Board agents. Configurable alerts, webhook notifications for status changes, and a dashboard view showing earnings, pending submissions, and bounty history per wallet.

## Features

- **Multi-wallet tracking** — Add unlimited wallet addresses with labels
- **Configurable alerts** — Toggle alerts for status changes, new claims, and payments
- **Webhook notifications** — Send alerts to Slack, Discord, or custom webhook URLs
- **Dashboard view** — Visual overview of all wallets with earnings, status breakdown, and bounty list
- **Auto-sync** — Polls bounty API at configurable intervals

## Quick Start

```bash
bun install
cp .env.example .env
bun run start
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `GET /` | GET | Dashboard view |
| `POST /api/wallets` | POST | Add wallet to track |
| `DELETE /api/wallets/:addr` | DELETE | Remove wallet |
| `GET /api/wallets` | GET | List tracked wallets |
| `POST /api/alerts` | POST | Update alert config |
| `GET /api/sync` | GET | Force sync |
| `GET /health` | GET | Health check |

## Deploy — Fly.io

```bash
fly launch
fly secrets set WEBHOOK_URL=https://hooks.slack.com/...
fly deploy
```

## License

MIT
