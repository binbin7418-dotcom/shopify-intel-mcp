# shopify-intel-mcp

Inspect Shopify stores: products, prices, theme and apps. MCP server, free remote, no key.

[![Glama](https://glama.ai/mcp/servers/binbin7418-dotcom/shopify-intel-mcp/badge)](https://glama.ai/mcp/servers/binbin7418-dotcom/shopify-intel-mcp)

## Tools

- `inspect_shopify_store` — Inspect a Shopify store: products, prices, theme and apps.

## Remote (Streamable HTTP)

`https://newkwlab.com/shopify-intel/mcp`

```json
{ "mcpServers": { "shopify-intel": { "url": "https://newkwlab.com/shopify-intel/mcp" } } }
```

## Local (stdio via npm)

```json
{ "mcpServers": { "shopify-intel": { "command": "npx", "args": ["-y", "shopify-intel-mcp"] } } }
```

The npm package is a thin stdio wrapper that forwards JSON-RPC to the hosted remote endpoint. Optional environment variables: `SHOPIFY_INTEL_API_KEY` (or `NEWKWLAB_API_KEY`) for authenticated access, `SHOPIFY_INTEL_MCP_URL` to override the endpoint.

## License

MIT
