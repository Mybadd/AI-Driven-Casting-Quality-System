# CastingIQ workspace

This React and TypeScript app serves the batch explorer, model review, historical comparisons, visual inspection and evaluation screens. Committed workbook aggregates and a policy snapshot power the data and methodology screens. Visual inspection measures photo exposure and Sobel edges in the browser. Two reference photos have hash-verified, recorded CNN results for offline use. New photo classifications use the local FastAPI service.

See the [project README](../README.md) for model preparation, API configuration and the Windows launcher. From this directory, `npm ci` installs the lockfile, `npm run dev` starts Vite, and `npm run build` produces a static bundle in `dist/`. The development server and local preview proxy API requests to port 8000 by default.

Run `npm run lint` for static checks. With the models prepared, use `npx playwright install chromium` followed by `npm run test:e2e` to exercise the built app with an isolated history database.
