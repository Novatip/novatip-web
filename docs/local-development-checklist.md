# Local development checklist

Use this checklist before opening a pull request for novatip-web.

## Setup

- Use the Node.js version named in `.nvmrc`.
- Copy `.env.example` to your local environment file and fill in test values only.
- Never commit real keys, tokens, or production data.

## Before you push

- Run the lint, type check, and test scripts listed in `package.json`.
- Check the pages you changed at a narrow mobile width as well as on desktop.
- Confirm that loading, empty, and error states still make sense.
- Review the diff for generated files and unrelated formatting changes.

## In the pull request

Say what changed, how you tested it, and include a screenshot for visible interface changes. Note any new environment variable by name, without its value.
