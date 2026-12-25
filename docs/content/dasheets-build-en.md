# Run DaSheets from source

Use Node 24, npm and a local HTTP server. The commands below use Python 3 to serve the build.

## Build and test {#build}

This checkout includes the packages needed for the sample. The build writes the editor to dist/dasheets. Run these commands from the repository root.

~~~sh
npm ci --ignore-scripts
npm run check
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
~~~

## Verify the result {#verify}

Open `http://127.0.0.1:8080/dasheets/` and [try the example](#dasheets.start.en). Leave the server running until you finish. Press Control and C together to stop it.

## Change the example {#edit}

Start in `apps/dasheets/main.tsx`. DaSheets has its own workbook engine. It resolves cell references and calculates the values shown in the grid. It shares the document contract and local save checks with the page editors. Run the checks again after a change. Use a fresh browser profile for the initial state.
