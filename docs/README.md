# Developing DaSheets

[Build and run](../README.md) · [Source entry](../apps/dasheets/main.tsx) · [Capabilities](capability.md) · [Validation](../lab/README.md)

DaSheets has its own workbook engine. It resolves cell references and calculates the values shown in the grid. It shares the document contract and local save checks with the page editors.

## Follow the example

1. Open Plant inventory. Three daisies at 5 each and four roses at 8 each make seven plants. The cost in E4 is 47.
2. Select B2, the number beside Daisy. In the formula bar, replace 3 with 6 and press Enter. Leave the unit costs and the Rose row alone.
3. Select B4. Its formula is =SUM(B2:B3) and the result is 10. E2 now shows 30 and E4 shows 62. Reload and check both totals again.

![The plant inventory grid with six daisies, four roses, a count of ten and a total cost of 62.](2.png)

## Recover a saved change

Open the same URL in a fresh profile. The counts revert to the synthetic fixture in that profile. Return to the original profile to recover the revised order.

## Edit the guide

The [source articles](content/) and their navigation metadata travel with this project. The shared reader consumes the stable section IDs. The instructions above work directly on GitHub.

## Other projects

[DaSlides](https://github.com/DaAppliedAI/daslides) · [DaDocs](https://github.com/DaAppliedAI/dadocs) · [DaDesk](https://github.com/DaAppliedAI/dadesk)
