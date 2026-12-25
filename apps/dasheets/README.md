# DaSheets 0.1.0-dev.1

DaSheets is a spreadsheet editor with a calculation engine. The example lets you change an order quantity and follow the formulas that update the count and cost.

The [entry file](main.tsx) provides the browser example. DaSheets has its own workbook engine. It resolves cell references and calculates the values shown in the grid. It shares the document contract and local save checks with the page editors. Use the [root instructions](../../README.md) to build and run it with Node 24. The [test procedure](../../docs/capability.md) describes the synthetic fixture, access assumptions and failure checks.

Da Environment integration remains unverified. The standalone edition uses local browser storage.

Aly Dawlad · Da Applied AI Lab · [MIT](../../LICENSE)
