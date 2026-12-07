# Virtual try-on (Higgsfield API)

On an order page (Admin), staff take a full-length photo of the client, tick the client's consent, and the platform asks
Higgsfield (model `bytedance/seedream/v5.0/pro/edit`, 1.5K, 3:4) to render the client wearing the ordered suit
(model photo + fabric + every detail). The result is copied into the client's private folder and shown to the client
in their account. It is a style preview, not a fit check.

## Turn it on
1. https://open.higgsfield.ai (Higgsfield API platform, sign in) → **API keys** → create a key. It shows a KEY ID and a KEY SECRET once.
2. Add credit/billing on the API platform (it is billed separately from the creative app subscription).
3. Hostinger → the site → Environment variables → add `HF_KEY` = `KEY_ID:KEY_SECRET` (never in the code or the chat), then redeploy.

Optional: `HF_TRYON_MODEL` to use another Higgsfield image-edit model with the same `prompt` + `image_urls` input.
Privacy: the client photo is sent to Higgsfield through a 30-minute signed link; Higgsfield keeps outputs at least 7 days.
