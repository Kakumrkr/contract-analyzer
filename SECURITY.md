# Data handling

ContractAI is designed for local use with synthetic or non-sensitive documents. Keep the Compose services bound to loopback. Do not expose this setup publicly as a service for confidential agreements.

## What stays on disk

The database stores the filename, extracted text, original PDF when present, review and recent chat. DOCX bytes are discarded after extraction. The default database is `backend/data/workspace.db`. Compose uses a named PostgreSQL volume. Application-level encryption at rest is absent. Use an encrypted disk and control access to database files, backups and exports.

The **Delete** action in the library removes a row and its contents. Access expires 24 hours after creation by default. Cleanup runs at startup and every five minutes while the API runs. Expiration does not erase backups, exported reports or data already sent to a provider. A request in progress can finish after deletion, but its result cannot recreate the deleted record.

Earlier releases stored local JSON files. Those files are untouched and outside the new cleanup policy. Review any existing `backend/data/*.json` files separately.

## Data sent to a provider

The bundled sample, local text comparison, rule checks, and offline evaluation do not invoke a model. With an API key configured, the upload workflow sends extracted text for analysis. Chat sends an excerpt, the question and recent messages. Optional live evaluations transmit synthetic fixtures. Review provider retention and contractual requirements before enabling these requests.

Keep keys exclusively in the backend environment. Never put a secret in a `VITE_` variable. Avoid logging request bodies, quotes, cookies or model payloads.

## Access model and limitations

An opaque HttpOnly, SameSite=Strict session cookie scopes document queries to a browser session. Losing the cookie also loses access. This is bearer-session isolation with no user registration, account recovery or sharing. The default limiter counts writes per client address within a single process. Proxy deployments can group users into one bucket.

Before public use, add authenticated accounts, TLS and secure cookies, deployment-specific secrets, shared quotas, provider spend controls, parser resource isolation, a retention policy and an independent security review. File signatures and DOCX expansion limits provide basic input filtering. Uploaded documents and model output remain untrusted.

For a suspected issue, contact the repository owner privately. Share only synthetic reproductions and redact identifiers, credentials and document text.
