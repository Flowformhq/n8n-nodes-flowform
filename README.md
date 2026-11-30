# n8n-nodes-flowform

[n8n](https://n8n.io) community nodes for [FlowForm](https://flowformhq.com), the open-source form endpoint and multi-step form engine.

- **FlowForm Trigger**: starts a workflow when a form receives a new submission. It registers a webhook subscription in FlowForm when the workflow is activated, removes it on deactivation, and verifies every delivery's signature.
- **FlowForm**: reads data.
  - **Submission → Get Many**: newest first, with "created after" and status filters; follows pagination.
  - **Form → Get Schema**: steps, fields, options and conditions.

## Installation

In n8n: **Settings → Community Nodes → Install**, then enter `n8n-nodes-flowform`. See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

Create a **FlowForm API** credential:

| Field | Value |
|---|---|
| Base URL | Your FlowForm URL, e.g. `https://forms.example.com` (self-hosted) or your FlowForm Cloud URL |
| API Token | A token from **FlowForm Admin → API Tokens** |

The token needs these abilities:

| Ability | Used by |
|---|---|
| `forms:read` | Credential test, form dropdowns |
| `submissions:read` | FlowForm → Get Many Submissions |
| `webhooks:manage` | FlowForm Trigger (creates and deletes its subscription) |

Prefer a token with an expiry. You can also create one on the command line: `php artisan token:create n8n you@example.com --abilities=forms:read,submissions:read,webhooks:manage --expires=365`.

## FlowForm Trigger

1. Add **FlowForm Trigger**, pick the credential, and choose a form, or **All Forms** for every form you own.
2. Activate the workflow. The node calls `POST /api/v1/webhooks` with `source: n8n` and stores the returned signing secret. Deactivating the workflow calls `DELETE /api/v1/webhooks/{id}`.
3. Each delivery is checked against the `X-FlowForm-Signature-256: t=<unix>,v1=<hmac>` header: HMAC-SHA256 of `"<t>.<raw body>"` with the subscription secret. The timestamp must be within 5 minutes. Unsigned or invalid requests get `401` and don't start the workflow.

The workflow receives FlowForm's webhook payload:

```json
{
  "event": "submission.created",
  "subscription_id": "…",
  "form": { "id": "…", "name": "Contact", "slug": "contact" },
  "submission": { "id": "…", "status": "completed", "submitted_at": "…", "data": { "email": "…" }, "meta": { "source": "…" } }
}
```

### Self-hosted notes

- FlowForm must be able to reach your n8n webhook URL. FlowForm blocks private and loopback targets by default. If n8n runs on the same private network (e.g. both in Docker on one host), set `FLOWFORM_WEBHOOKS_ALLOW_PRIVATE_TARGETS=true` in FlowForm's `.env`, or use n8n's public `WEBHOOK_URL`.
- Retries need a real FlowForm queue worker. With `QUEUE_CONNECTION=sync`, a failed delivery is attempted once.
- A user can have at most 25 active subscriptions.

## Development

```bash
npm install
npm run lint
npm run build
npm test        # builds, then runs the signature verification tests
```

## License

[MIT](LICENSE)
