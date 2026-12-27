> **Free Chrome Extension:** https://chromewebstore.google.com/detail/shopify-product-exporter/innpfdkhcoajoddbehlipcjjogfdhhfp · **$9 trial:** https://newkwlab.com/go/competitor-trial

# shopify-intel-mcp

Inspect Shopify stores: products, prices, theme and apps. MCP server, local implementation, no API key.

[![Glama](https://glama.ai/mcp/servers/binbin7418-dotcom/shopify-intel-mcp/badge)](https://glama.ai/mcp/servers/binbin7418-dotcom/shopify-intel-mcp)

## Tools

- `inspect_shopify_store` — Inspect a public Shopify store by URL or domain: whether it is Shopify, store name, theme, currency, detected apps/trackers, product count, price range/median, top vendors/types/tags, sample products with prices and availability, and collections. Arguments: `url` (e.g. `https://www.gymshark.com` or `gymshark.com`), optional `limit` (sample products, 1–50, default 10).

## Local (stdio via npm)

```json
{ "mcpServers": { "shopify-intel": { "command": "npx", "args": ["-y", "shopify-intel-mcp"] } } }
```

The npm package is a self-contained Node.js (>=18) stdio MCP server with no dependencies. It reads the public storefront endpoints `products.json` / `collections.json` and homepage HTML directly from your machine; no API key, account, or hosted proxy is required.

## Remote (Streamable HTTP)

A hosted endpoint is also available at `https://newkwlab.com/shopify-intel/mcp` (free tier: 5 calls/day).

```json
{ "mcpServers": { "shopify-intel": { "url": "https://newkwlab.com/shopify-intel/mcp" } } }
```

## License

MIT
