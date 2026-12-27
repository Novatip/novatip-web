# Novatip Web FAQ

## What is this repository?

This is the Novatip web app. It is a Next.js and TypeScript project, with application code in `src`, static assets in `public` and deployment settings in `vercel.json`.

## Where should I start?

Read the README and `CONTRIBUTING.md`, check the Node version in `.nvmrc`, then copy `.env.example` to your local environment file and fill in the values you need.

## Which scripts should I use?

Use the scripts declared in `package.json` for development, linting, tests and production builds. Tests are configured with Vitest in `vitest.config.mts`.

## The app does not start locally. What should I check first?

Check your Node version against `.nvmrc`, reinstall dependencies from `package-lock.json`, and confirm every variable in `.env.example` is set. Include the full error when you report the problem.

## How should I format my change?

Follow `.editorconfig`, `.prettierrc` and `.eslintrc.json`. Run the lint and test scripts before you open a pull request.

## What should I include in a bug report?

Include your operating system, browser, Node version, the page affected, steps to reproduce, what you expected, what happened and a screenshot if the problem is visual. Do not share secrets from your environment file.
