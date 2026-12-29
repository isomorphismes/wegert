// SPDX-License-Identifier: GPL-3.0-or-later
(async function explore() {
    "use strict";
    const byId = id => document.getElementById(id);
    const canvas = byId("portrait"), grid = byId("grid");
    const pointers = new Map(), history = [];
    let renderer, pending = false, failed = false, messageTimer;
    let scene, placing = "zeros", gesture;
    const scale = () => 2 * scene.halfHeight / canvas.height;
    const midpoint = () => [canvas.width / 2, canvas.height / 2];
    const clamp = height => Math.min(100000, Math.max(0.01, height));

    function notify(message, persistent = false) {
        const box = byId("message");
        box.textContent = message;
        box.hidden = false;
        clearTimeout(messageTimer);
        if (!persistent) messageTimer = setTimeout(() => { box.hidden = true; }, 2000);
    }

    function unavailable(error) {
        failed = true;
        console.error(error);
        byId("backend").textContent = "Unavailable";
        byId("formula").hidden = true;
        grid.hidden = true;
        document.querySelectorAll("#explorer button").forEach(button => button.disabled = true);
        notify("The interactive view needs WebGPU or WebGL 2. Try reloading, or open the reference image.", true);
        const link = document.createElement("a");
        link.href = "rendered_images/wegert_g.png";
        link.textContent = " View PNG ↗";
        link.style.textDecoration = "underline";
        byId("message").append(link);
    }

    function resize() {
        canvas.width = grid.width = Math.max(1, canvas.clientWidth);
        canvas.height = grid.height = Math.max(1, canvas.clientHeight);
        pointers.clear();
        gesture = null;
        if (scene?.initialView) fit();
        refresh();
    }

    function fit() {
        // Show all three original roots on narrow screens too.
        scene.center = [3, 0];
        scene.halfHeight = Math.max(3.5, 3 * canvas.height / canvas.width);
        scene.initialView = true;
    }

    function reset() {
        scene = {zeros: [[1, 0], [2, 0], [5, 0]], poles: []};
        fit();
        choose("zeros");
    }

    function choose(kind) {
        placing = kind;
        byId("zero").setAttribute("aria-pressed", kind === "zeros");
        byId("pole").setAttribute("aria-pressed", kind === "poles");
    }

    function remember() {
        if (history.length === 64) history.shift();
        history.push(structuredClone(scene));
    }

    function world([x, y]) {
        return [scene.center[0] + (x - canvas.width / 2) * scale(),
                scene.center[1] - (y - canvas.height / 2) * scale()];
    }

    function anchor(point, pixel, height) {
        scene.halfHeight = clamp(height);
        const here = world(pixel);
        scene.center = scene.center.map((v, i) => v + point[i] - here[i]);
        scene.initialView = false;
        refresh();
    }

    function zoom(pixel, multiplier) {
        anchor(world(pixel), pixel, scene.halfHeight * multiplier);
    }

    const number = v => String(+Math.abs(v).toPrecision(5));
    const signed = v => (v < 0 ? "−" : "") + number(v);
    function term(v, imaginary = false) {
        if (v === 0) return "";
        return (v < 0 ? " − " : " + ") +
            (imaginary && Math.abs(v) === 1 ? "" : number(v)) + (imaginary ? "i" : "");
    }

    function product(points) {
        return points.map(([x, y]) => "(z" + term(-x) + term(-y, true) + ")").join("") || "1";
    }

    function position([x, y]) {
        byId("position").textContent = "z = " + signed(x) + term(y, true);
    }

    function drawGrid() {
        const context = grid.getContext("2d");
        const {width, height} = grid;
        context.clearRect(0, 0, width, height);
        context.font = "12px monospace";
        context.fillStyle = "#181818";
        const units = scale() * 80;
        const decade = 10 ** Math.floor(Math.log10(units));
        const step = [1, 2, 5, 10].find(n => n * decade >= units) * decade;
        for (const horizontal of [false, true]) {
            const size = horizontal ? height : width;
            const center = scene.center[horizontal ? 1 : 0];
            const first = Math.ceil((center - size / 2 * scale()) / step);
            const count = Math.ceil(size * scale() / step);
            for (let i = 0; i <= count; i++) {
                const v = (first + i) * step;
                const p = Math.round(size / 2 + (v - center) / scale() * (horizontal ? -1 : 1)) + .5;
                context.strokeStyle = v === 0 ? "#181818aa" : "#18181832";
                context.beginPath();
                context.moveTo(horizontal ? 0 : p, horizontal ? p : 0);
                context.lineTo(horizontal ? width : p, horizontal ? p : height);
                context.stroke();
                if (horizontal && p < 104) continue;
                if (horizontal) context.fillText(signed(v) + (v ? "i" : ""), 7, p - 4);
                else context.fillText(signed(v), p + 4, height - 8);
            }
        }
    }

    function refresh() {
        if (failed || pending || !renderer) return;
        pending = true;
        requestAnimationFrame(() => {
            pending = false;
            if (failed) return;
            try {
                renderer.draw(scene);
                if (!grid.hidden) drawGrid();
                const numerator = byId("numerator"), denominator = byId("denominator");
                numerator.textContent = product(scene.zeros);
                denominator.hidden = !scene.poles.length;
                denominator.textContent = denominator.hidden ? "" : product(scene.poles);
                byId("undo").disabled = !history.length;
                byId("clear").disabled = !scene.zeros.length && !scene.poles.length;
                const fraction = byId("fraction");
                fraction.style.pointerEvents = fraction.scrollWidth > fraction.clientWidth ? "auto" : "";
                if (!pointers.size) position(scene.center);
            } catch (error) { unavailable(error); }
        });
    }

    function nearest(point, kinds, radius) {
        let hit = null, best = radius * scale();
        for (const kind of kinds) {
            scene[kind].forEach(([x, y], index) => {
                const distance = Math.hypot(x - point[0], y - point[1]);
                if (distance <= best) {
                    hit = {kind, index, original: [x, y]};
                    best = distance;
                }
            });
        }
        return hit;
    }

    function insert(point, radius) {
        const opposite = placing === "zeros" ? "poles" : "zeros";
        const hit = nearest(point, [opposite], radius);
        if (!hit && scene[placing].length >= 64) {
            notify("The limit is 64 zeros and 64 poles.");
            return;
        }
        remember();
        if (hit) scene[opposite].splice(hit.index, 1);
        else scene[placing].push(point);
        refresh();
    }

    function pixel(event) {
        const box = canvas.getBoundingClientRect();
        return [(event.clientX - box.left) * canvas.width / box.width,
                (event.clientY - box.top) * canvas.height / box.height];
    }

    function pinch() {
        const [[a, b], [c, d]] = pointers.values();
        return {middle: [(a + c) / 2, (b + d) / 2], distance: Math.max(1, Math.hypot(a - c, b - d))};
    }

    canvas.addEventListener("pointerdown", event => {
        if (event.button !== 0 || !renderer || failed) return;
        canvas.setPointerCapture(event.pointerId);
        const start = pixel(event);
        pointers.set(event.pointerId, start);
        if (pointers.size === 1) {
            const radius = event.pointerType === "mouse" ? 12 : 24;
            const point = world(start);
            gesture = {start, radius, point, target: nearest(point, ["zeros", "poles"], radius)};
        } else if (pointers.size === 2) {
            const {middle, distance} = pinch();
            gesture = {distance, point: world(middle), height: scene.halfHeight};
        } else if (pointers.size === 3) {
            gesture = null;
            remember();
            reset();
            refresh();
        }
    });

    function move(event) {
        const current = pixel(event);
        if (!renderer || failed) return;
        position(world(current));
        if (!pointers.has(event.pointerId) || !gesture) return;
        pointers.set(event.pointerId, current);
        if (pointers.size === 2) {
            const {middle, distance} = pinch();
            anchor(gesture.point, middle, gesture.height * gesture.distance / distance);
            return;
        }
        const dx = current[0] - gesture.start[0], dy = current[1] - gesture.start[1];
        if (!gesture.moved) {
            if (Math.hypot(dx, dy) < (event.pointerType === "mouse" ? 3 : 8)) return;
            if (gesture.target) remember();
            gesture.moved = true;
        }
        if (!gesture.target) {
            anchor(gesture.point, current, scene.halfHeight);
            return;
        }
        const {kind, index, original} = gesture.target;
        scene[kind][index] = [original[0] + dx * scale(), original[1] - dy * scale()];
        refresh();
    }

    function finish(event) {
        if (!pointers.has(event.pointerId)) return;
        if (event.type === "pointerup" && gesture && pointers.size === 1 && !failed) {
            move(event);
            if (!gesture.moved) {
                const point = world(pixel(event));
                insert(gesture.target?.original ?? point, gesture.radius);
            } else if (gesture.target) {
                const {kind, index} = gesture.target;
                const opposite = kind === "zeros" ? "poles" : "zeros";
                const hit = nearest(scene[kind][index], [opposite], gesture.radius);
                if (hit) {
                    scene[opposite].splice(hit.index, 1);
                    scene[kind].splice(index, 1);
                    refresh();
                }
            }
        }
        pointers.delete(event.pointerId);
        gesture = null; // A remaining finger after a pinch cannot insert a factor.
    }

    canvas.addEventListener("pointermove", move);
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
        canvas.addEventListener(event, finish);
    }
    canvas.addEventListener("wheel", event => {
        if (!renderer || failed || event.ctrlKey) return;
        event.preventDefault();
        if (!pointers.size) zoom(pixel(event), Math.exp(Math.sign(event.deltaY) * .16));
    }, {passive: false});
    const actions = {
        zero: () => choose("zeros"), pole: () => choose("poles"),
        undo: () => { if (history.length) scene = history.pop(); },
        clear: () => { remember(); scene.zeros = []; scene.poles = []; },
        reset: () => { remember(); reset(); },
        plus: () => zoom(midpoint(), .75), minus: () => zoom(midpoint(), 1 / .75),
        axes: () => {
            grid.hidden = !grid.hidden;
            byId("axes").setAttribute("aria-pressed", !grid.hidden);
        }
    };
    for (const [id, action] of Object.entries(actions)) {
        byId(id).onclick = () => {
            if (!renderer || failed || pointers.size) return;
            action();
            refresh();
        };
    }
    window.addEventListener("keydown", event => {
        if (event.altKey || event.repeat || failed || !renderer) return;
        const key = event.key.toLowerCase();
        const id = event.ctrlKey || event.metaKey ? (key === "z" ? "undo" : null) :
            {z:"zero", p:"pole", g:"axes", r:"reset", "+":"plus", "=":"plus", "-":"minus"}[key];
        if (id) {
            event.preventDefault();
            byId(id).click();
        }
    });

    resize();
    reset();
    new ResizeObserver(resize).observe(canvas);
    try {
        renderer = await createPortrait(canvas, unavailable);
        byId("backend").textContent = renderer.name;
        refresh();
    } catch (error) { unavailable(error); }
})();
