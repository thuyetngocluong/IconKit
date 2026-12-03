# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub's private vulnerability reporting: open the **Security** tab of <https://github.com/thuyetngocluong/IconKit>, choose **Report a vulnerability**, and describe the problem, the affected version and how to reproduce it. Please do not open a public issue for a vulnerability.

If the **Report a vulnerability** button is not there yet (private vulnerability reporting is off by default on a new repository and is turned on right after this one is created), open a regular issue that only asks for a private way to reach you (for example an e-mail address) and contains no details of the problem; the maintainer will follow up privately for the rest.

You will get an answer as soon as the maintainer can read it. This is a volunteer project and offers no response-time guarantee.

## Scope

IconKit ships static assets (SVG in asset catalogs, Android VectorDrawables and Compose code, web modules) and a local command-line search tool (`skills/icon-kit/scripts/icons.mjs`). Nothing in the shipped libraries or the CLI uses the network at runtime.

The generator (`tools/`) is the only part that downloads anything: it fetches pinned npm tarballs and verifies each one against the integrity hash recorded in `packs/<id>/pack.json` before using it. Problems of interest include:

- a way to make the generator or the CLI execute code from an icon file, a metadata file or a query;
- a way to make the generator write outside its generated directories;
- a bypass of the integrity check on the pinned tarballs;
- generated output that contains script or unexpected external references (for example in an SVG).

Vulnerabilities in the upstream icon sets themselves belong to those projects.

## Supported versions

Only the latest release receives fixes.
