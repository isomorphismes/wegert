# Wegert in a browser

Open the standalone **Wegert.html** from the
[Wegert browser workflow](https://github.com/isomorphismes/wegert/actions/workflows/pages.yml)
in a browser. The workflow's Wegert-browser artifact includes that file and a
digest list for the multi-file site. No server or network connection is
needed for the standalone portrait. The source, book and Android links
still go online.

Press Z or P to choose a zero or pole. Tap a marker to add another copy or
cancel an opposite factor. Drag a marker to change its position. Drag empty
space to pan. Pinch or scroll to zoom around a point. G toggles the grid.
Clear leaves the constant function 1. Reset, R or a three-finger tap brings
back the original cubic. Undo reverses an edit. The readout shows the
complex coordinate under the pointer or the centre of the view. Coordinates
in the formula are rounded to five significant figures.

The renderer is named below the field. WebGPU uses the WGSL source in
`code/wegert.wgsl`. When WebGPU is unavailable, WebGL 2 uses the same
`code/wegert.frag.in` and `code/wegert_color.glsl` as the Android renderer.
Use `?renderer=webgpu` or `?renderer=webgl2` to require a specific API.
Without either, the app links to a labelled reference image. Browser
controls own their factor state, with 64 slots per kind. Marker editing
and the formula read that same state. The initial camera is centred at 3
to include all three roots across screen sizes.

## Move the site

The [browser workflow](../.github/workflows/pages.yml) pins
[Cat Food](https://github.com/isomorphisms/catfood/blob/d505f300ce9cdbb493d26e7b45c241d7a14fb079/render/README.md)
and stages the exact checkout with `catfood render wegert COMMIT DESTINATION`.
Choose a new absolute directory under an existing parent. Cat Food looks
up that commit among the verified local checkouts for Wegert. Its file map
excludes Android packages, build inputs and unrelated media.

Serve that directory under any prefix on HTTPS or localhost. Its scripts,
shaders and artwork use relative URLs. For a single file, run
`node _/browser/standalone.cjs SITE_FILE_DIRECTORY NEW_HTML_FILE` from
the project root. This embeds the staged sources, artwork and licence.
The publisher is a separate job. It deploys on the wegert branch only
when Pages is enabled. A different host needs just the staged directory.

## Check the browser build

The workflow uses Playwright Core 1.62.1 and Chromium headless shell with
SwiftShader. From the project root, `node _/browser/test.cjs SITE_FILE_DIRECTORY HTML_FILE`
runs the nested-prefix and offline checks. The optional CHROMIUM environment
variable selects a local Chromium executable. The tests compare the two
renderers on five scenes, exercise the limit and fallback, and check edits,
panning, pinch and reset in the application. This measures software rendering.
It makes no performance claim for a physical phone or graphics card.
