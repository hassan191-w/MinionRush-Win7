# Minion Rush Community Server (0.1.0)

Independent backend foundation for the community Windows port. It does not impersonate Gameloft services or bypass purchases. Discord is the identity provider; this service stores a separate game profile and save.

## Included API

- `GET /api/health` — health check.
- `GET /api/auth/discord` and callback — Discord OAuth2 sign-in using the `identify` scope only.
- `GET /api/me`, `POST /api/logout` — current player and logout.
- `GET /api/save`, `PUT /api/save` — per-player JSON save (128 KiB maximum).
- `GET /api/leaderboard` — score table.
- `POST /api/races`, `GET /api/races/:id`, `POST /api/races/:id/join`, `POST /api/races/:id/finish` — basic race rooms and results.

## Run locally (Node.js 20+)

1. `npm install`
2. Copy `.env.example` to `.env`.
3. Set a random `SESSION_SECRET` (at least 32 characters).
4. Create a Discord application and set its OAuth2 redirect URL to the exact `DISCORD_REDIRECT_URI` in `.env`. Add its client ID and secret.
5. `npm start`
6. Open `http://localhost:3000/api/health`.\n7. Run the automated server smoke tests with `npm test`.

For public hosting set `BASE_URL`, `DISCORD_REDIRECT_URI`, and `COOKIE_SECURE=true` with HTTPS. Never commit `.env` or share the Discord client secret. Use Discord's official OAuth2 application configuration.

## Phone hosting (Termux)

Install Node.js in Termux, copy this folder to the phone, then follow the same steps. The phone must stay powered and connected for the service to remain reachable. For access outside your home network, use a secure HTTPS reverse proxy/tunnel; do not expose the raw HTTP port to the public internet.

## Important limitations

- The JSON file store is an MVP for a single server instance, not production-grade multi-instance storage. Back up `data/store.json`.
- OAuth session cookies are signed and HttpOnly. HTTPS is required for public deployment.
- The race score endpoint accepts client-submitted scores. It is a prototype leaderboard, not cheat-proof competitive scoring.
- No original Minion Rush client protocol has been identified or implemented yet. The game client must be modified to call this API; this server alone does not reconnect retired official services.
- Purchases are not faked. Any future store integration must use a legitimate provider and clearly distinguish real purchases from local test progression.
