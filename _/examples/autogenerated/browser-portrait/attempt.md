# Wegert in a browser

A scene has a center, positive half height, and two lists of complex factors
with at most 64 entries apiece. A pointer gesture updates that scene. The
formula, field and markers all read it. Opposite factors at the same location
cancel one pair at a time. The browser may fit the initial camera to show
all three roots, but resizing must leave the factors alone.

For each sample point the field accumulates signed phase and log modulus.
The existing GLSL supplies the WebGL 2 reference. The WebGPU implementation
must reproduce the field, HCL conversion and markers. The browser host
needs DOM pointer capture, resize observation, WebGPU device and canvas
contexts, and a WebGL 2 context on browsers without WebGPU. No such Idriç
browser host is present in this application. JavaScript owns these browser
bindings and WGSL is served as source. This is a browser application, with
no claim of Idriç shader emission or Android execution. A generated
replacement must pass the same per-pixel and interaction comparisons.
