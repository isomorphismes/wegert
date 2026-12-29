const assert = require("node:assert/strict");

// Isolate the two renderers from pointer events and animation frames, while
// loading the actual script and shaders from the staged site at its current prefix.
module.exports = async function compare(browser, baseURL) {
    const pages = [];
    const errors = [];
    async function open(requested) {
        const page = await browser.newPage();
        pages.push(page);
        page.on("pageerror", error => errors.push(error.message));
        page.on("console", message => {
            if (message.type() === "error") errors.push(message.text());
        });
        if (!requested) {
            await page.addInitScript(() => Object.defineProperty(navigator, "gpu", {value: undefined}));
        }
        const url = baseURL + (requested ? "?renderer=" + requested : "");
        await page.route(url, route => route.fulfill({
            contentType: "text/html",
            body: '<canvas width="480" height="360"></canvas><script src="code/portrait.js"></script>'
        }));
        await page.goto(url);
        const name = await page.evaluate(async () => {
            const canvas = document.querySelector("canvas");
            window.renderer = await createPortrait(canvas, error => console.error(error.message));
            return renderer.name;
        });
        assert.equal(name, requested === "webgpu" ? "WebGPU" : "WebGL 2");
        return page;
    }

    async function pixels(page, scene) {
        const data = await page.evaluate(scene => {
            const canvas = document.querySelector("canvas");
            const copy = document.createElement("canvas");
            copy.width = canvas.width;
            copy.height = canvas.height;
            const context = copy.getContext("2d");
            renderer.draw(scene);
            context.drawImage(canvas, 0, 0);
            const rgba = context.getImageData(0, 0, copy.width, copy.height).data;
            const chunks = [];
            for (let i = 0; i < rgba.length; i += 4096) {
                chunks.push(String.fromCharCode(...rgba.subarray(i, i + 4096)));
            }
            return btoa(chunks.join(""));
        }, scene);
        return Buffer.from(data, "base64");
    }

    function sample(data, x, y, rgb) {
        const index = (y * 480 + x) * 4;
        assert.ok(rgb.every((v, i) => Math.abs(data[index + i] - v) <= 2), `RGB at (${x},${y})`);
        assert.equal(data[index + 3], 255);
    }

    try {
        const gpu = await open("webgpu"), gl = await open("webgl2"), fallback = await open("");
        const constant = {center: [0, 0], halfHeight: 3.5, zeros: [], poles: []};
        const scenes = [
            {...constant, center: [3, 0], zeros: [[1, 0], [2, 0], [5, 0]]},
            {center: [2.4, 0.1], halfHeight: 4.2, zeros: [[1.1, -1], [2, 0], [5.07, 0.5]],
                poles: [[1, 0.9], [0.85, -0.8]]},
            {...constant, poles: [[0, 0]]},
            constant,
            {...constant, zeros: Array.from({length: 64}, (_, i) => [Math.sin(i * .1), Math.cos(i * .1)]),
                poles: Array.from({length: 64}, (_, i) => [2 * Math.sin(i * .1), 2 * Math.cos(i * .11)])}
        ];
        const colors = [[82, 190, 178], [134, 177, 218], [24, 24, 24], [212, 141, 155], [97, 189, 156]];
        sample(await pixels(fallback, scenes[0]), 137, 180, [245, 242, 235]);
        for (const [index, scene] of scenes.entries()) {
            const [a, b] = await Promise.all([pixels(gpu, scene), pixels(gl, scene)]);
            assert.equal(a.length, 480 * 360 * 4);
            assert.equal(a.length, b.length);
            for (const frame of [a, b]) sample(frame, 240, 180, colors[index]);
            let maximum = 0;
            for (let i = 0; i < a.length; i++) maximum = Math.max(maximum, Math.abs(a[i] - b[i]));
            assert.ok(maximum <= 2, `scene ${index} maximum channel difference ${maximum}`);
        }
        for (const page of [gpu, gl]) {
            for (const kind of ["zeros", "poles"]) {
                await assert.rejects(page.evaluate(scene => renderer.draw(scene),
                    {...constant, [kind]: Array(65).fill([0, 0])}), /64 zeros and 64 poles/);
            }
        }
        assert.deepEqual(errors, []);
    } finally {
        await Promise.all(pages.map(page => page.close()));
    }
};
