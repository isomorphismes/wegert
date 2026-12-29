const assert = require("node:assert/strict");
const {createServer} = require("node:http");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright-core");
const compare = require("./compare.cjs");
const [site, standalone] = process.argv.slice(2);
const prefix = "/test/a-different-host/";
const types = {html: "text/html", css: "text/css", js: "text/javascript", png: "image/png"};
const server = createServer((request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path.startsWith(prefix)) {
        const file = path.slice(prefix.length) || "index.html";
        try {
            const body = readFileSync(join(site, file));
            response.setHeader("Content-Type", types[file.split(".").pop()] || "text/plain");
            return response.end(body);
        } catch { /* Fail missing assets below. */ }
    }
    response.writeHead(404).end();
});

const original = "(z − 1)(z − 2)(z − 5)";
async function exercise(browser, url, name) {
    const page = await browser.newPage({viewport: {width: 960, height: 640}, hasTouch: true});
    const errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", r => { if (!r.ok()) errors.push(r.url()); });
    page.on("request", request => {
        if (url.startsWith("file:") && request.url() !== url) errors.push(request.url());
    });
    await page.goto(url);
    await page.waitForFunction(expected => document.querySelector("#backend").textContent === expected, name);
    const plane = page.locator("#portrait");
    // The Undo button changes state on reset. Compare the field away from
    // toolbar, readout and formula so a changed label cannot pass for a draw.
    async function field() {
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const {x, y, width, height} = await plane.boundingBox();
        return page.screenshot({clip: {
            x: x + width * .2, y: y + height * .4, width: width * .6, height: height * .2
        }});
    }
    const box = await plane.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2, unit = box.height / 7;
    const formula = async (numerator, denominator = "") => {
        await page.waitForFunction(([n, d]) =>
            document.querySelector("#numerator").textContent === n &&
            document.querySelector("#denominator").textContent === d, [numerator, denominator]);
    };
    const drag = async (a, b, c, d) => {
        await page.mouse.move(a, b);
        await page.mouse.down();
        await page.mouse.move(c, d, {steps: 4});
        await page.mouse.up();
    };
    await formula(original);
    const first = await field();
    await page.click("#pole");
    await page.mouse.click(x, y);
    await formula(original, "(z − 3)");
    assert.ok(!(await field()).equals(first), "unchanged portrait");
    await page.click("#zero");
    await page.mouse.click(x, y);
    await formula(original);
    await page.mouse.click(x - unit, y);
    await formula(original + "(z − 2)");
    await page.click("#undo");
    await formula(original);
    await drag(x - unit, y, x - unit, y - unit);
    await page.waitForFunction(() => document.querySelector("#numerator").textContent.includes("i"));
    await page.click("#undo");
    await formula(original);
    await drag(x, y + 50, x + 54, y + 55);
    await formula(original);
    assert.ok(!(await field()).equals(first), "unchanged portrait");
    await page.click("#reset");
    await page.click("#clear");
    await formula("1");
    await page.click("#reset");
    await formula(original);
    assert.ok((await field()).equals(first), "reset did not restore portrait");
    await page.click("#axes");
    assert.equal(await page.locator("#grid").isVisible(), true);
    await page.click("#axes");
    await page.click("#plus");
    assert.ok(!(await field()).equals(first), "unchanged portrait");
    await page.click("#reset");

    await page.setViewportSize({width: 320, height: 568});
    const small = await plane.boundingBox();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
    const cx = small.x + small.width / 2, cy = small.y + small.height / 2;
    // The rightmost initial root must be visible, tappable and cancellable.
    await page.click("#pole");
    await page.touchscreen.tap(cx + small.width / 3, cy);
    await formula("(z − 1)(z − 2)");
    await page.click("#undo");
    await formula(original);
    const before = await field();
    const session = await page.context().newCDPSession(page);
    const pinch = (type, spread) => session.send("Input.dispatchTouchEvent", {
        type, touchPoints: spread ? [{x:cx-spread, y:cy, id:1}, {x:cx+spread, y:cy, id:2}] : []
    });
    await pinch("touchStart", 30);
    await pinch("touchMove", 65);
    await pinch("touchEnd", 0);
    assert.ok(!(await field()).equals(before), "pinch had no effect");
    await formula(original);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(name, url.startsWith("file:") ? "offline" : "nested", "interaction checks passed");
}

server.listen(0, "127.0.0.1", async () => {
    let browser;
    try {
        const base = "http://127.0.0.1:" + server.address().port + prefix;
        browser = await chromium.launch({executablePath: process.env.CHROMIUM, args: [
            "--enable-unsafe-webgpu", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
            "--use-vulkan=swiftshader", "--enable-features=Vulkan", "--disable-vulkan-surface"
        ]});
        console.log("Chromium", browser.version(), "SwiftShader");
        await compare(browser, base);
        console.log("Five WebGPU and WebGL 2 scenes, fallback and factor limits passed");
        await exercise(browser, base, "WebGPU");
        await exercise(browser, base + "?renderer=webgl2", "WebGL 2");
        await exercise(browser, pathToFileURL(standalone).href, "WebGPU");
        await exercise(browser, pathToFileURL(standalone).href + "?renderer=webgl2", "WebGL 2");
    } catch (error) {
        console.error(error);
        process.exitCode = 1;
    } finally {
        if (browser) await browser.close();
        server.close();
    }
});
