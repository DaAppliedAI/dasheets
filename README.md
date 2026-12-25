![DaSheets · Research preview. A comparison chart rises above the Spring Market budget and shows planned and actual costs.](lab/media/banner.png)

*Recalculate workbook formulas locally. The agent dashboard in the poster illustrates the design.*

# DaSheets

DaSheets is a spreadsheet editor with a calculation engine. The example lets you change an order quantity and follow the formulas that update the count and cost.

[Source version 0.1.0](https://github.com/DaAppliedAI/dasheets/releases/tag/v0.1.0) · [Version DOI · 10.5281/zenodo.25620109](https://doi.org/10.5281/zenodo.25620109) · [Capabilities](docs/capability.md) · [Lab records](lab/records.json) · [Contribute](CONTRIBUTING.md) · [MIT](LICENSE)

[Application checks](https://github.com/DaAppliedAI/dasheets/actions/workflows/app-check.yml) · [Lab preflight](https://github.com/DaAppliedAI/dasheets/actions/workflows/lab-check.yml) · [Checksums](https://github.com/DaAppliedAI/dasheets/releases/download/v0.1.0/SHA256SUMS) · [Posters](lab/media/)

## Build locally

Use Node.js 24, npm and Python 3. The development build uses a desktop browser and its local storage. The sample needs no account, model key or paid service. Installation downloads dependencies from npm. After the build you can work offline.

From the repository root, run the following commands.

~~~sh
npm ci --ignore-scripts
npm run check
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
~~~

Open [the local DaSheets example](http://127.0.0.1:8080/dasheets/) in a fresh browser profile. Keep the address and port the same when reopening a file.

## Check the cost of three more daisies

1. Open Plant inventory. Three daisies at 5 each and four roses at 8 each make seven plants. The cost in E4 is 47.
2. Select B2, the number beside Daisy. In the formula bar, change 3 to 6 and press Enter. Leave the unit costs and the Rose row alone.
3. Select B4. Its formula is =SUM(B2:B3) and the result is 10. E2 now shows 30 and E4 shows 62. Reload and check both totals again.

**Expected result.** Changing B2 from 3 to 6 recalculated B4 from 7 to 10 and E4 from 47 to 62. After reloading, B4 still used =SUM(B2:B3).

![The plant inventory grid with six daisies, four roses, a count of ten and a total cost of 62.](docs/2.png)

## How the example works

DaSheets has its own workbook engine. It resolves cell references and calculates the values shown in the grid. It shares the document contract and local save checks with the page editors.

The [application entry](apps/dasheets/main.tsx) sets up the example. Inspect the [implementation notes](apps/dasheets/README.md), [tests](tests/) and [technical guide](docs/README.md) to adapt it.

**Compatibility.** The browser example is standalone. Da Environment is the host for integrated applications. Compatibility with a released host build has yet to be tested. This repository does not install a macOS app.

**Limits and recovery.** Open the same URL in a fresh profile. The counts revert to the synthetic fixture in that profile. Return to the original profile to recover the revised order. Changes stay in the current browser profile. Use a temporary profile for a clean test. Stop the server with Control-C. To remove the example, discard that test profile and the cloned project after preserving any work you need.

## People and reuse

Project contributor and software author · [Aly Dawlad](https://github.com/alydawlad) (@alydawlad)  
Publisher · [Da Applied AI Lab](https://daappliedai.org)  
Maintainers · [DaAppliedAI](https://github.com/DaAppliedAI)

See [citation details](CITATION.cff), [credits and licences](THIRD_PARTY_NOTICES.md), [security reporting](SECURITY.md) and [changes](CHANGELOG.md).

Related projects · [DaSlides](https://github.com/DaAppliedAI/daslides) · [DaDocs](https://github.com/DaAppliedAI/dadocs) · [DaDesk](https://github.com/DaAppliedAI/dadesk)
