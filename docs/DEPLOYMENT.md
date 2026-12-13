# Production hosting and releases

## Hosting target

The game is a static HTML/CSS/JavaScript application with no server-side runtime, API, or database. The production target is GitHub Pages, published from the `dist/` directory by GitHub Actions.

Expected project-site URL:

`https://ibrahimmohamed124.github.io/Pocket-Tanks-Web-Edition/`

The URL becomes live after the first successful deployment. No application secrets or hosting credentials are required by the workflow.

## One-time GitHub Pages setting

Before the first deployment:

1. Open the repository's **Settings**.
2. Open **Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Save the setting.

The workflow creates/uses the `github-pages` deployment environment. Restrict that environment's deployment branch to `main` in **Settings → Environments → github-pages** if environment protection is required.

## Deployment flow

The existing CI workflow is also the production deployment workflow:

- Pull requests run `npm test` and `npm run build`; they do not deploy.
- Pushes to `main` run the same checks, build `dist/`, upload the Pages artifact, and deploy it.
- A manual run from **Actions → CI → Run workflow** can redeploy the selected `main` branch.
- The deployment job only runs after the test/build job succeeds.

The build output includes `version.json`, which reports the application package name and version. It can be checked at:

`https://ibrahimmohamed124.github.io/Pocket-Tanks-Web-Edition/version.json`

## Release versioning

The repository uses Semantic Versioning in `package.json`:

- **PATCH** (`1.1.2`): backwards-compatible fixes and maintenance.
- **MINOR** (`1.2.0`): backwards-compatible gameplay features.
- **MAJOR** (`2.0.0`): incompatible changes to the product or its public contract.

For each release:

1. Update `package.json` to the intended version.
2. Add the release highlights to `CHANGELOG.md`.
3. Merge the version change into `main` after CI passes.
4. Create and push an annotated tag from the merged `main` commit, replacing the version below as appropriate:

```bash
git switch main
git pull --ff-only origin main
git tag -a v1.1.1 -m "Release v1.1.1"
git push origin v1.1.1
```

The tag-triggered Release workflow verifies that the tag exactly matches `package.json`, reruns tests and the production build, then creates a GitHub Release containing:

- A `.tar.gz` archive of the deployable `dist/` site.
- A SHA-256 checksum for that archive.
- GitHub-generated release notes.

Do not create a release tag from an unmerged feature branch.

## Custom domain

No custom domain is configured. To add one later, configure it under **Settings → Pages → Custom domain**, then create the DNS records GitHub Pages specifies and enable HTTPS after DNS verification. Do not add a `CNAME` file until the domain is selected and configured.
