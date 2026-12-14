# Passport Photo browser regression test

From a checkout with Node.js 18+:

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
node tests/passport-photo.cjs
```

The test serves the static site locally and uses generated color images, never real passport photos. It tests the two-person quantity regression, crop/print navigation, removing photos, pagination, mobile width and PNG/JPEG print density. Optionally set `CHROMIUM_PATH` to use an installed Chromium binary, or point `CROPPER_DIR` to a directory containing Cropper.js 1.6.2's `cropper.min.js` and `cropper.min.css` for offline test runs.
