# Notices

## Vendored browser runtime (Apache-2.0)

`hosted-sites/bank/runtime/`, `hosted-sites/wallet/runtime/` and
`hosted-sites/marketplace/runtime/` are identical vendored copies of the
nsdeploy browser runtime (https://github.com/cognizant-ai-lab/nsdeploy,
Apache License 2.0) at nsdeploy commit `53a787c` (2026-11-11), with the
local edits documented in each copy's `runtime/README.md` (agentTools as
`website_<name>` tools, irreversible-action confirmation, partner-network
model/step-limit handling). Edited files carry a change notice near the
top. The full Apache-2.0 license text is preserved in each copy at
`runtime/LICENSE.txt`, and at `hosted-sites/<site>/LICENSE`.

This runtime is included so the three hosted sites are reproducible
exactly as deployed. It is not original Remember Together code and the
repo MIT license does not apply to it.

## Everything else

Engine, three-origin demo, benchmark, Meko adapter/wiring, and the
per-site pages, actions, manifests, HOCON and network files outside
`runtime/` are original work under the MIT license in `LICENSE`.
Synthetic data only; built with AI assistance, disclosed.
