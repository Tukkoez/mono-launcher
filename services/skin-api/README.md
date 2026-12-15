# Mono skin API

A single-file Cloudflare Worker that makes Mono skins visible to other Mono
players. It implements the `CustomSkinAPI` contract used by CustomSkinLoader, so
no Minecraft server plugin or mod is needed on the game side.

```
Mono (Settings)  ──PUT──▶  Worker + KV  ◀──GET──  CustomSkinLoader
      skin.png              skin.png              <root>/<player>.json
```

Reads are public. Writes require `x-mono-key` when `MONO_KEY` is configured.
The public Mono launcher points at the project-hosted deployment by default;
follow this guide only if you want to run your own server or migrate it.

## Deploy

1. Install Wrangler and sign in:

   ```bash
   npm install -g wrangler
   wrangler login
   ```

2. Create a KV namespace and copy its `id`:

   ```bash
   wrangler kv namespace create SKINS
   ```

3. Edit `wrangler.toml`. The repo already has the project-hosted Worker's KV
   namespace id, so for your own deployment replace `id` with the namespace you
   just created.

4. Set an upload key. Use a long random value; this is the only thing stopping
   strangers from overwriting textures:

   ```bash
   wrangler secret put MONO_KEY
   ```

5. Deploy:

   ```bash
   wrangler deploy
   ```

   Wrangler prints a URL such as `https://mono-skin-api.your-name.workers.dev`.

6. In Mono, open **Settings → Skin sharing**, replace the default URL with your
   Worker URL, and paste the same key. Leave the key empty only for read-only
   viewing or if you intentionally run an open server.

7. On **Skins**, apply a texture and enable **Share with other Mono players**.
   Everyone using the same URL sees it in-game through CustomSkinLoader.

The worker accepts an optional path prefix, so `https://example.com/mono` works
if you route `/mono/*` to it. The manifest then lives at
`https://example.com/mono/<player>.json`.

## Verify

```bash
# Publish a skin (use your own key and a real PNG)
curl -X PUT "https://YOUR-WORKER.workers.dev/api/skins/Tuk4Tuk/skin.png" \
  -H "x-mono-key: YOUR_KEY" \
  -H "content-type: image/png" \
  --data-binary @skin.png

# Read the CustomSkinAPI manifest
curl "https://YOUR-WORKER.workers.dev/Tuk4Tuk.json"
```

Expected manifest:

```json
{
  "username": "Tuk4Tuk",
  "skins": { "default": "https://YOUR-WORKER.workers.dev/api/skins/Tuk4Tuk/skin.png" },
  "capes": { "cape": "https://YOUR-WORKER.workers.dev/api/skins/Tuk4Tuk/cape.png" }
}
```

## Limits and notes

- Cloudflare's free plan is enough for a friends group. KV is eventually
  consistent; a new texture can take a minute to appear worldwide.
- Textures are limited to 8 MB, 4096×4096, square or 2:1 aspect ratio.
- Reads are cached for 5 minutes and manifests for 1 minute at the edge.
- Removing a skin from Mono does not delete the uploaded copy. Use
  `DELETE /api/skins/<player>/skin.png` with the key, or delete the KV entry.
- This service does not provide Mojang or Microsoft skins. It only shares
  textures that Mono uploads.
- If you run an open server (`MONO_KEY` unset), anyone who knows the URL can
  replace any player's texture. Set a key.
- For extra protection, put Cloudflare Access or a WAF rate limit in front of
  `PUT`/`DELETE`, or keep the worker on a private custom domain.

## API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/<player>.json` | none | CustomSkinAPI manifest |
| `GET` | `/api/skins/<player>/skin.png` | none | Skin texture |
| `GET` | `/api/skins/<player>/cape.png` | none | Cape texture |
| `PUT` | `/api/skins/<player>/skin.png` | key | Upload skin |
| `PUT` | `/api/skins/<player>/cape.png` | key | Upload cape |
| `DELETE` | `/api/skins/<player>/<file>` | key | Remove texture |
| `GET` | `/` | none | Health text |
