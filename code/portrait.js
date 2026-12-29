// Browser bindings for the same factor state, viewport and colours on both APIs.
async function createPortrait(canvas, onLost) {
    "use strict";
    const requested = new URLSearchParams(location.search).get("renderer");
    const maxFactors = 64;
    let gpuContext;

    async function source(path) {
        const embedded = document.getElementById(path);
        if (embedded?.type === "text/plain") return embedded.textContent;
        const response = await fetch(path);
        if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
        return response.text();
    }

    async function prepareWebGPU() {
        const adapter = await navigator.gpu?.requestAdapter();
        if (!adapter) throw new Error("No WebGPU adapter available");
        const code = await source("code/wegert.wgsl");
        const format = navigator.gpu.getPreferredCanvasFormat();
        const device = await adapter.requestDevice();
        const values = new Float32Array(8 + 4 * maxFactors);
        const counts = new Uint32Array(values.buffer, 24, 2);
        let pipeline, buffer, group;
        try {
            const module = device.createShaderModule({code});
            pipeline = await device.createRenderPipelineAsync({
                layout: "auto",
                vertex: {module, entryPoint: "vertex"},
                fragment: {module, entryPoint: "portrait", targets: [{format}]}
            });
            device.pushErrorScope("validation");
            buffer = device.createBuffer({
                size: values.byteLength,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
            });
            group = device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: [{binding: 0, resource: {buffer}}]
            });
            const error = await device.popErrorScope();
            if (error) throw error;
        } catch (error) {
            device.destroy();
            throw error;
        }

        // Acquiring this context locks the canvas to WebGPU. Do it only after
        // the shader and resources are ready so WebGL can still take over.
        gpuContext = canvas.getContext("webgpu");
        if (!gpuContext) {
            device.destroy();
            throw new Error("No WebGPU canvas available");
        }
        gpuContext.configure({device, format, alphaMode: "opaque"});
        device.lost.then(info => onLost(new Error(info.message || "WebGPU device lost")));
        device.addEventListener("uncapturederror", event => onLost(event.error));
        return {
            name: "WebGPU",
            draw({center, halfHeight, zeros, poles}) {
                const {width, height} = canvas;
                values.set([center[0], center[1], halfHeight, width / height, width, height]);
                counts.set([zeros.length, poles.length]);
                zeros.forEach((point, i) => values.set(point, 8 + 4 * i));
                poles.forEach((point, i) => values.set(point, 10 + 4 * i));
                device.queue.writeBuffer(buffer, 0, values);
                const encoder = device.createCommandEncoder();
                const pass = encoder.beginRenderPass({
                    colorAttachments: [{
                        view: gpuContext.getCurrentTexture().createView(),
                        loadOp: "clear", storeOp: "store"
                    }]
                });
                pass.setPipeline(pipeline);
                pass.setBindGroup(0, group);
                pass.draw(3);
                pass.end();
                device.queue.submit([encoder.finish()]);
            }
        };
    }

    async function prepareWebGL() {
        const [fragment, color] = await Promise.all([
            source("code/wegert.frag.in"), source("code/wegert_color.glsl")
        ]);
        const gl = canvas.getContext("webgl2", {alpha: false, antialias: false, depth: false});
        if (!gl) throw new Error("No WebGL 2 context available");
        canvas.addEventListener("webglcontextlost", () => onLost(new Error("WebGL 2 context lost")));
        const program = gl.createProgram();
        function attach(type, code) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, code);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                throw new Error(gl.getShaderInfoLog(shader));
            }
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER, `#version 300 es
            out vec2 v_ndc;
            void main() {
                v_ndc = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
                gl_Position = vec4(v_ndc, 0.0, 1.0);
            }`);
        // An embedded script can have a leading newline before #version.
        attach(gl.FRAGMENT_SHADER, fragment.trimStart().replace("/*__WEGERT_COLOR_CORE__*/", color));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }
        gl.useProgram(program);
        const uniform = name => gl.getUniformLocation(program, "u_" + name);
        const centerLocation = uniform("center"), heightLocation = uniform("half_height");
        const aspect = uniform("aspect"), resolution = uniform("resolution");
        const zeroCount = uniform("zero_count"), poleCount = uniform("pole_count");
        const zeroArray = uniform("zeros[0]"), poleArray = uniform("poles[0]");
        return {
            name: "WebGL 2",
            draw({center, halfHeight, zeros, poles}) {
                const {width, height} = canvas;
                gl.viewport(0, 0, width, height);
                gl.uniform2fv(centerLocation, center);
                gl.uniform1f(heightLocation, halfHeight);
                gl.uniform1f(aspect, width / height);
                gl.uniform2f(resolution, width, height);
                gl.uniform1i(zeroCount, zeros.length);
                gl.uniform1i(poleCount, poles.length);
                if (zeros.length) gl.uniform2fv(zeroArray, zeros.flat());
                if (poles.length) gl.uniform2fv(poleArray, poles.flat());
                gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
        };
    }

    let renderer;
    if (requested !== "webgl2") {
        try {
            renderer = await prepareWebGPU();
        } catch (error) {
            if (requested === "webgpu" || gpuContext) throw error;
            console.warn("Falling back to WebGL 2", error);
        }
    }
    renderer ??= await prepareWebGL();
    return {
        name: renderer.name,
        draw(scene) {
            if (scene.zeros.length > maxFactors || scene.poles.length > maxFactors) {
                throw new RangeError("The portrait supports up to 64 zeros and 64 poles");
            }
            renderer.draw(scene);
        }
    };
}
