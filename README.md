# jest-bdd-generator

Bridgeing Jest tests to Gherkin feature files

## Monorepo layout
- [`packages/sdk`](packages/sdk/README.md) - the [`jest-bdd-generator`](https://www.npmjs.com/package/jest-bdd-generator) library on NPM.
- [`packages/demo](packages/demo/README.md) - runnable examples that exercise the CLI commands, HTML report generationm and UI widgets against real test suits.
- [`packages/website](packages/website/README.md) - Docusaurus documetation site.

Before you change or write a feature file, read the [rule for the cells of `Examples`](packages/website/docs/exampleCells.md): they are JavaScript or JSON, and also JSX for a `.test.tsx` file, so text needs quotes.

Additional build and tooling configuration lives under `common/`, managed by Rush.

## Prerequisites
- Node.js ">=20.14.0 <21.0.0",
- Install `Rush` globally if you have not already:
    ```bash
    npm install -g @microsoft/rush
    ```

## Install and build
```bash
rush update # install dependencies via pnpm.
rush build # compile packages respecting the dependency graph
```

## Run demo, docs, and debugging
- SDK: `cd packages/sdk && rushx build:watch` to start debugging. Other packages refer to its live build.
- demo app: `cd pakcages/demo && rushx start` to launch the example UI. For other CLI demos, refer to package-level README.md.
- Documentation site: `cd packages/website && rushx start` to spin up the Docusaurus dev server. (Dev build without live lunr search)

## Releasing
Every merge to `main` runs [`publish.yaml`](.github/workflows/publish.yaml). When a change note from `rush change` asks for a `patch`, `minor` or `major` release, the workflow bumps the version on `main`, publishes to NPM and tags the commit. Without one, or with `none` only, it publishes nothing.

- If a run fails, use "Re-run failed jobs", or start the workflow by hand. It publishes the version that is already on `main`.
- `cd packages/sdk && rushx test:publish` rehearses a release on your computer. It never contacts the real NPM to publish.
- NPM accepts the workflow as a [trusted publisher](https://docs.npmjs.com/trusted-publishers). An owner of the NPM package adds it once: organization `tiktok`, repository `jest-bdd-generator`, workflow `publish.yaml`, no environment, and "npm publish" ticked under the allowed actions. NPM drops the setting if no release succeeds within 2 days, so add it right before the first release.
- The `BOT_ACCESS_TOKEN` secret must be allowed to push to `main`.
