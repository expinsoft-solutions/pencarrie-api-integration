# Pencarrie API Integration

Fetches a supplier product feed (CSV), caches it, and serves it as a
paginated JSON API — the pattern used for pulling a wholesale/distributor
catalog into a Next.js storefront.

## What it does

- Downloads and parses a CSV product feed (`src/pages/api/products.ts`)
- Caches the parsed feed to avoid re-fetching on every request
  (`src/utils/cache.ts`)
- Serves the catalog as paginated JSON (default page size: 5000)
- Includes a dynamic product page (`src/pages/a/[slug].tsx`)

## Tech stack

- **Next.js 15** + **TypeScript**
- **Tailwind CSS 4**
- **csv-parse** for feed parsing
- **adm-zip** for handling zipped feed downloads

## Getting started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to view it locally.

## Accessibility

Built with accessibility best practices in mind, targeting WCAG 2.1 AA.

## License

MIT — see [LICENSE](./LICENSE).
