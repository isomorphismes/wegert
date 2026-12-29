// WebGPU counterpart of wegert.frag.in and wegert_color.glsl.
struct Portrait {
    center: vec2f,
    half_height: f32,
    aspect: f32,
    resolution: vec2f,
    zero_count: u32,
    pole_count: u32,
    // Uniform arrays have 16-byte stride. The two counts are independent.
    factors: array<vec4f, 64>,  // xy zero, zw pole
}
@group(0) @binding(0) var<uniform> scene: Portrait;

struct Vertex {
    @builtin(position) position: vec4f,
    @location(0) ndc: vec2f,
}

@vertex fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
    let corners = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
    return Vertex(vec4f(corners[index], 0, 1), corners[index]);
}

fn srgb_component(linear: f32) -> f32 {
    let value = max(linear, 0.0);
    if (value <= 0.0031308) {
        return 12.92 * value;
    }
    return 1.055 * pow(value, 1.0 / 2.4) - 0.055;
}

// Polar CIE L*u*v*, D65 white point, R hcl() convention.
fn hcl_to_srgb(hue_degrees: f32, chroma: f32, lightness: f32) -> vec3f {
    let hue = radians(hue_degrees);
    let u = chroma * cos(hue) / (13.0 * lightness) + 0.19783982482140777;
    let v = chroma * sin(hue) / (13.0 * lightness) + 0.46833630293240974;
    let y = select(lightness / 903.2962962962963,
                   pow((lightness + 16.0) / 116.0, 3.0), lightness > 8.0);
    let x = (9.0 * y * u) / (4.0 * v);
    let z = y * (12.0 - 3.0 * u - 20.0 * v) / (4.0 * v);
    return saturate(vec3f(
        srgb_component( 3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
        srgb_component(-0.9692660 * x + 1.8760108 * y + 0.0415560 * z),
        srgb_component( 0.0556434 * x - 0.2040259 * y + 1.0572252 * z)
    ));
}

fn wegert_color_from_phase_log_modulus(phase: f32, log_modulus: f32) -> vec3f {
    let hue = 360.0 * fract(phase / 6.28318530717958647692);
    let band = fract(log_modulus / 2.30258509299404568402);
    let lightness = 66.0 + 4.0 * band + 3.0 * fract(hue / 100.0);
    return hcl_to_srgb(hue, 45.0, lightness);
}

@fragment fn portrait(input: Vertex) -> @location(0) vec4f {
    let z = scene.center + input.ndc * scene.half_height * vec2f(scene.aspect, 1);
    let world_per_pixel = 2.0 * scene.half_height / scene.resolution.y;
    let dark = vec3f(0.09411765);
    let light = vec3f(0.96078431, 0.94901961, 0.92156863);
    var phase = 0.0;
    var log_modulus = 0.0;
    var marker = vec3f(0);
    var marked = false;
    for (var i = 0u; i < scene.zero_count; i++) {
        let delta = z - scene.factors[i].xy;
        let distance = length(delta);
        let radius = distance / world_per_pixel;
        if (radius < 6.0) {
            marker = select(dark, light, radius < 4.2);
            marked = true;
        } else {
            phase += atan2(delta.y, delta.x);
            log_modulus += log(max(distance, 1.0e-12));
        }
    }
    for (var i = 0u; i < scene.pole_count; i++) {
        let delta = z - scene.factors[i].zw;
        let offset = abs(delta / world_per_pixel);
        if (max(offset.x, offset.y) < 6.0 && abs(offset.x - offset.y) < 1.15) {
            return vec4f(dark, 1);
        }
        phase -= atan2(delta.y, delta.x);
        log_modulus -= log(max(length(delta), 1.0e-12));
    }
    if (marked) {
        return vec4f(marker, 1);
    }
    return vec4f(wegert_color_from_phase_log_modulus(phase, log_modulus), 1);
}
