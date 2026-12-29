# Shopping List for iPhone

A web app: a shopping list that sorts itself into supermarket sections, recipe cards with steps, and expiry dates with barcode scanning. Starting a shop gives the list the whole screen. It's the companion to an Android app, but shares no data with it.

Lists, recipes and dates stay on each person's own phone, with no accounts. Two things are sent out: the names of items the app can't place itself, and scanned barcodes, both to [Open Food Facts](https://world.openfoodfacts.org). Camera pictures never leave the phone.

## Installing on an iPhone
Open the site in Safari, tap **Share**, then **Add to Home Screen**. Do this before adding anything: the Home Screen app keeps its own data, separate from Safari's. Deleting it from the Home Screen deletes that data.

## Sharing recipes
The share button on a recipe makes a link with the whole recipe inside it. iPhones open links in Safari rather than the Home Screen app, so the page offers to copy it, and **Recipes > Add shared** pastes it in.

## Publishing
Make the repository public, choose **Settings > Pages > Source: GitHub Actions**, then run the "Test and publish" workflow. After that, every push to `main` is tested and published.

## Working on it
There's no build step. Try it with `python3 -m http.server -d site`.

- `npm test` checks the logic, using the Android app's own test cases.
- `node test/app.e2e.mjs` uses the whole app in a phone-sized browser, including scanning (needs Playwright).
- `site/foods.js` lists which foods go where. Keep it in step with the Android app's `SectionClassifier.kt`.
- New files in `site` must be added to the list in `site/sw.js`, or they won't work offline. A test checks this.
- This app shares a web address with other GitHub Pages apps on the same account, so anything it saves must have a name starting `shopping-list`.

Uses [Preact and htm](https://github.com/developit/htm) and [zxing-wasm](https://github.com/Sec-ant/zxing-wasm), both in `site/vendor` with their licences.
