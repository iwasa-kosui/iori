# iori

A personal knowledge management platform connected to the Fediverse, running on Cloudflare Workers.

## Setup

Deploy iori to your own Cloudflare account with one command:

```bash
npx github:iwasa-kosui/iori deploy
```

You do not need to clone the repository. You need Node.js 24.x, git, and a Cloudflare account. The account needs R2 enabled and the Workers Paid plan, which starts at $5 per month. Choose your domain before you publish, because changing it later breaks follow relationships and passkeys.

To try iori on your machine without a Cloudflare account, run `npx github:iwasa-kosui/iori dev`. For options and details, see [Deployment](apps/iori/README.md#deployment) in the iori README.

The application lives in [`apps/iori`](apps/iori). Start with its README:

- [README (English)](apps/iori/README.md)
- [README (日本語)](apps/iori/README.ja.md)
- [Self-hosting and deployment](apps/iori/docs/operations/deploy.md)
- [Contributing](apps/iori/CONTRIBUTING.md)
- [Security policy](apps/iori/SECURITY.md)

## Repository Layout

| Path                       | Description                                          |
| -------------------------- | ---------------------------------------------------- |
| `apps/iori`                | The iori server and web client                       |
| `packages/result`          | The Result type and Railway Oriented Programming kit |
| `packages/iori-plugin-api` | The API that iori plugins are written against        |

Install the dependencies from the repository root with `pnpm install`, then follow the Setup section of the iori README.

## History

iori was developed in [iwasa-kosui/monorepo](https://github.com/iwasa-kosui/monorepo) until December 2026, first as `apps/microblog` and then as `apps/iori`. This repository keeps that history. References such as `iwasa-kosui/monorepo#1088` in older commit messages point to Pull Requests in the monorepo.

## License

[MIT](LICENSE). See [THIRD_PARTY_NOTICES.md](apps/iori/THIRD_PARTY_NOTICES.md) for the bundled third-party assets.
