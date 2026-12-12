# Security Policy

## Reporting a vulnerability

Please report vulnerabilities privately, either through
[GitHub Security Advisories](https://github.com/shuji-bonji/pdf-reader-mcp/security/advisories/new)
or by e-mail to the address on the maintainer's GitHub profile. Do not open a public issue.

Include the version, how the server is started (stdio, or exposed over HTTP through a gateway),
and the steps or a proof of concept. You will get an acknowledgement within a few days, and the
details stay private until a fixed version is published.

## Supported versions

Only the latest published version receives security fixes. Clients started with
`npx -y @shuji-bonji/pdf-reader-mcp` (without `@latest`) can keep running an older cached
version; use `@latest` or pin the fixed version.

## Scope and deployment notes

- This server speaks stdio only and has no authentication. If you expose it over HTTP, put
  authentication in front of it.
- The tools are called by an LLM, whose arguments can be steered by the documents it reads.
  `read_url` therefore connects only to public addresses (since 0.34.0); allow hosts on your own
  network explicitly with `PDF_READER_PRIVATE_HOSTS` or `privateHosts` in
  `~/.config/pdf-agent-stack/config.json`. See the README section "Destinations read_url connects to".
- Since 0.35.0, tools that take a `file_path` read only inside the input folders
  (`PDF_INPUT_DIRS` or `inputDirs`) and the output folder (`PDF_OUTPUT_DIR` or `outputDir`), set
  in the environment or in `~/.config/pdf-agent-stack/config.json` (at least one is required). A
  relative path is looked up only in those folders. See the README section "Readable folders".
