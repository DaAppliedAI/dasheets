# DaSheets capability checks

**Objective.** Check the cost of three more daisies. Check the result with a synthetic fixture and repeat it after reloading. This is an implementation check for 0.1.0-dev.1. It makes no claim about user outcomes.

## Recalculate totals after a quantity changes

`recalculate-dependent-totals` · A garden organiser

**Starting point.** Open Plant inventory. Three daisies at 5 each and four roses at 8 each make seven plants. The cost in E4 is 47.

**Check.** Select B2, the number beside Daisy. In the formula bar, replace 3 with 6 and press Enter. Leave the unit costs and the Rose row alone. Select B4. Its formula is =SUM(B2:B3) and the result is 10. E2 now shows 30 and E4 shows 62. Reload and check both totals again.

**Expected result.** Changing B2 from 3 to 6 recalculated B4 from 7 to 10 and E4 from 47 to 62. After reloading, B4 still used =SUM(B2:B3).

This example covers multiplication and SUM in a single browser workbook. It does not establish compatibility with every spreadsheet function or file format.

## Inspect the formula behind a result

`inspect-a-cell-formula` · A garden organiser

**Starting point.** Select the total in cell B4.

**Check.** Click B4. Compare the expression with its two inputs, then change B2 and inspect the expression again.

**Expected result.** The formula bar shows =SUM(B2:B3) while the grid shows a number.

A cell containing a fixed value has no formula to display.

## Reopen a saved edit

`reopen-local-edit` · A person editing a local sample

**Starting point.** One editable sample, a known value, a working browser storage area and a second value to save.

**Check.** Record the file ID, update one value and finish editing. Reload from the same origin and profile. Compare the ID, edited value and a neighbouring value. Repeat on a fresh profile and verify that the original sample opens.

**Expected result.** The same file opens with the changed value and the other sample content intact.

A different browser profile or origin has its own storage. Removing the site data discards the local copy. No remote synchronisation is implied.

## Reproduce the result

Use the [build instructions](../README.md) and inspect the [fixture](../apps/dasheets/main.tsx). The desktop browser can read and write its local storage. No account or external service is required after installation. The interface under test is the browser edition. There is no verified Da Environment host version.

1. Open Plant inventory. Three daisies at 5 each and four roses at 8 each make seven plants. The cost in E4 is 47.
2. Select B2, the number beside Daisy. In the formula bar, replace 3 with 6 and press Enter. Leave the unit costs and the Rose row alone.
3. Select B4. Its formula is =SUM(B2:B3) and the result is 10. E2 now shows 30 and E4 shows 62. Reload and check both totals again.

**Observed on macOS 27.0.1, arm64, Chromium, Node 24.18.1 and npm 11.16.0.** Changing B2 from 3 to 6 recalculated B4 from 7 to 10 and E4 from 47 to 62. After reloading, B4 still used =SUM(B2:B3).

**Failure and recovery.** Open the same URL in a fresh profile. The counts revert to the synthetic fixture in that profile. Return to the original profile to recover the revised order. A fresh profile isolates the fixture. Keep the original profile to return to its earlier state. The test covers a single local origin and provides no cross-device portability guarantee.

## Shared implementation

The three editors implement the same task, `reopen-local-edit`. DaDesk reads the title and routes to the provider. It does not implement the editor write itself.

| Provider | Fixture ID | Observed result |
| --- | --- | --- |
| [DaSlides](https://github.com/DaAppliedAI/daslides) | garden-slides | After a reload, slide 1 kept “Ask which beds get the morning sun.” Presenting from slide 2 opened “Where to plant”. |
| [DaDocs](https://github.com/DaAppliedAI/dadocs) | garden-doc | The opening paragraph kept “Water on Sunday.” after reload. The Saturday heading and the instruction to move the watering cans were still present. |
| [DaSheets](https://github.com/DaAppliedAI/dasheets) | garden-sheet | Changing B2 from 3 to 6 recalculated B4 from 7 to 10 and E4 from 47 to 62. After reloading, B4 still used =SUM(B2:B3). |

See [the Lab manifest](../lab/records.json) for the version and provider relationships. The [shared package inventory](../shared.json) records source digests. Treat a change in those digests as a reason to test each affected provider.
