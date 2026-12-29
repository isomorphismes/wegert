// Package the exact staged browser source without minification or a server.
// Use the directory produced by catfood render, not an Android build tree.
const {readFileSync, writeFileSync} = require("node:fs");
const {join} = require("node:path");
const [site, output] = process.argv.slice(2);
if (!site || !output) throw new Error("Expected a static site directory and a new output file");
const read = name => readFileSync(join(site, name), "utf8");
const png = name => "data:image/png;base64," + readFileSync(join(site, name)).toString("base64");
let html = read("index.html");
function inline(pattern, value) {
    if (!html.includes(pattern)) throw new Error("Missing resource reference " + pattern);
    html = html.replaceAll(pattern, () => value);
}
function script(text, attributes = "") {
    if (/<\/script/i.test(text)) throw new Error("Cannot safely embed script");
    return "<script" + attributes + ">\n" + text + "\n</script>";
}
inline('<link rel="stylesheet" href="style.css">', "<style>\n" + read("style.css") + "</style>");
inline("rendered_images/wegert-icon-512.png", png("rendered_images/wegert-icon-512.png"));
const shaders = ["code/wegert.wgsl", "code/wegert.frag.in", "code/wegert_color.glsl"];
inline('<script src="code/portrait.js"></script>',
    shaders.map(path => script(read(path), ' type="text/plain" id="' + path + '"')).join("\n") +
    script(read("code/portrait.js")));
inline('<script src="code/explorer.js"></script>', script(read("code/explorer.js")));
inline("rendered_images/wegert_g.png", png("rendered_images/wegert_g.png"));
inline("</body>", script(read("COPYING"), ' type="text/plain" id="GPL-3.0"') + "\n</body>");
writeFileSync(output, html, {flag: "wx"});
