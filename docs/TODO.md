# TODO

Actions that are not tracked by a GitHub issue yet.

## Hosting

- [ ] **Serve `index.html`, `sw.js` and `version.json` with `Cache-Control: no-cache`.**
      No deployment config lives in this repository, so the headers have to be
      checked on the host. Without them the browser or the CDN can keep
      serving the previous files after a deployment: the "new version" dialog
      then reloads into the old code, including through the hard-reload
      fallback of `src/Features/appConfig/services/reloadApp.js`. Hashed files
      under `/assets/` can stay cached for a long time.
