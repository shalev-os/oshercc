# Installing the private terminal telemetry adapter

This small opt-in extension uses the existing private dashboard GitHub collector, cache, and exact Nginx route. It does not add a listener, API route, credential, timer, or service. No data is emitted through the public demo. No private logs are read.

## Packaging
The collector reads the existing two public repositories as before and adds only the Terminal repository's exact Package Terminal Design workflow on main. Pull requests and other terminal workflows are excluded. A green package never attests to publication. To install after review, back up the existing root-owned `/usr/local/libexec/osher-github-telemetry` (including mode), stage the pinned `collect.py` beside it as root mode 0755, then atomically rename that staged file into place. Run only the existing `osher-github-telemetry.service` and inspect the normalized status on the existing private route. Do not create a route on any public vhost. If needed, restore the backed-up helper and run the existing unit again. No change to unit, Nginx or Cloudflare configuration is required.

## Publication (manual, fail closed)
An authorized verifier must use the **existing protected HTTPS terminal session** to fetch the response bodies for `/` (save as `index.html`), `/terminal.css`, `/terminal.mjs` and `/connection.mjs` from the live gateway. Use a fresh/no-cache fetch and verify the terminal actually connects. Capture the observation Unix time, e.g. `date +%s`, at that check. Do not share or save Access tokens, cookies or private logs. A package archive, local disk copy, unauthenticated response, or successful service check alone is not serve proof.

From the directory containing those four **observed response bodies** (not the downloaded GitHub artifact), write the small digest fixture. Then, from the reviewed, pinned checkout on the terminal host, run the registrar:

```sh
sha256sum index.html terminal.css terminal.mjs connection.mjs > served.sha256
sudo python3 ops/github-telemetry/register_terminal_release.py \
  --release "$APPROVED_FULL_TERMINAL_COMMIT" \
  --observed-at "$OBSERVED_AT_UNIX_SECONDS" \
  --served-digests /path/to/served.sha256
```

The administrator-supplied evidence is a trust boundary. The registrar rejects invalid or stale input, compares the four observed hashes with the installed fixed path and the exact immutable GitHub revision using allowlisted URLs, then atomically writes a root-owned local observation. Mixed revisions and inconsistent bytes do not register. The collector checks file ownership and freshness independently, never reads caller-supplied paths, and emits only the verified SHA, source and observation time. Observations age out in five minutes and **do not renew automatically**; an authorized verifier must repeat the protected observation. Do not weaken Access or add a credential to avoid that requirement.

A read-only fixture runs without a server or network: `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s ops/github-telemetry`.
