/** As cores saem direto em sRGB, iguais às do protótipo, sem conversão do Three.js. */

export const TILE_VERT = /* glsl */ `
attribute vec2 iCell;
attribute float iFace;
attribute vec3 iColor;
attribute vec3 iFloor;
attribute vec3 iTeam;
attribute vec4 iState; // x: pode colocar, y: pode remover, z: ocupada, w: vitória
attribute vec2 iExtra; // x: destaque do mouse ou teclado, y: torre removida aqui
varying vec2 vUv;
varying float vFace;
varying vec3 vColor;
varying vec3 vFloor;
varying vec3 vTeam;
varying vec4 vState;
varying vec2 vExtra;
void main() {
    vUv = position.xz + 0.5;
    vFace = iFace; vColor = iColor; vFloor = iFloor; vTeam = iTeam; vState = iState; vExtra = iExtra;
    gl_Position = projectionMatrix * viewMatrix * vec4(position.x + iCell.x, 0.0, position.z + iCell.y, 1.0);
}`;

export const TILE_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTime;
uniform float uTurn;
uniform float uTop;
varying vec2 vUv;
varying float vFace;
varying vec3 vColor;
varying vec3 vFloor;
varying vec3 vTeam;
varying vec4 vState;
varying vec2 vExtra;

const vec3 INK = vec3(0.114, 0.067, 0.278);
const vec3 DEEP = vec3(0.082, 0.047, 0.251);
const vec3 BOARD = vec3(0.141, 0.075, 0.373);

vec3 face(vec2 q, vec2 dx, vec2 dy) {
    vec2 uv = q / 120.0 + 0.5;
    vec2 inside = step(vec2(0.01), uv) * step(uv, vec2(0.99));
    vec2 slot = vec2(mod(vFace, 8.0), floor(vFace / 8.0 + 0.001));
    return textureGrad(uAtlas, (slot + clamp(uv, 0.01, 0.99)) / 8.0, dx / 960.0, dy / 960.0).rgb * inside.x * inside.y;
}

void main() {
    // O desenho gira ao contrário do tabuleiro, para o número ficar sempre de pé.
    float c = cos(uTurn), s = sin(uTurn);
    vec2 p = (vUv - 0.5) * 100.0;
    vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    vec2 stretch = mix(vec2(0.92, 1.25), vec2(0.95), uTop);
    vec2 t = (q - vec2(0.0, mix(18.0, 14.0, uTop))) / stretch + vec2(0.0, 15.0);
    vec2 dx = dFdx(q), dy = dFdy(q);
    vec3 shape = face(q, dx, dy);
    float number = face(t, dx / stretch, dy / stretch).g;

    float corner = step(47.5, vFace);
    float place = vState.x, remove = vState.y, owned = vState.z, win = vState.w;
    float pulse = 0.5 - 0.5 * cos(uTime * 4.833);

    vec3 bg = mix(mix(vFloor, DEEP, clamp((vUv.x + vUv.y) / 1.8, 0.0, 1.0)), vec3(0.545, 0.482, 0.910), corner);
    bg = mix(bg, mix(mix(BOARD, vTeam, 0.34), mix(BOARD, vTeam, 0.85), win), owned);
    vec3 ink = mix(vColor, INK, corner);
    vec3 digits = vec3(1.0);
    float glow = (1.0 - corner) * (1.0 - 0.6 * owned);

    vec3 lit = mix(vColor, vec3(1.0), corner);
    bg = mix(bg, mix(lit, mix(vec3(1.0), vec3(0.80, 0.74, 1.0), corner), 0.42 * pulse), place);
    bg = mix(bg, mix(vec3(1.0), vec3(1.0, 0.45, 0.62), pulse), remove);
    bg = mix(bg, mix(BOARD, vec3(1.0, 0.24, 0.50), 0.55), vExtra.y);
    ink = mix(ink, INK, max(place, 0.0));
    digits = mix(digits, INK, place);
    glow *= 1.0 - max(place, remove);

    bg += vColor * shape.b * 0.42 * glow;
    float shapeAlpha = shape.r * mix(1.0, mix(0.45, 1.0, corner), owned);
    vec3 col = mix(bg, ink, shapeAlpha);
    col = mix(col, digits, number * (1.0 - owned));

    vec2 e = min(vUv, 1.0 - vUv);
    vec2 w = max(fwidth(vUv), vec2(0.0001));
    float strong = max(max(place, remove), max(win * owned, vExtra.y));
    vec2 size = max(w, vec2(mix(0.014, 0.034, strong)));
    vec2 line = 1.0 - smoothstep(size - w * 0.5, size + w * 0.5, e);
    float edge = max(line.x, line.y);
    vec3 border = mix(mix(vColor, vec3(1.0), corner), vec3(1.0), strong);
    col = mix(col, border, edge * mix(mix(0.36, 0.5, corner), 1.0, strong));
    col *= 1.0 + 0.5 * vExtra.x;
    col += 0.05 * vExtra.x;
    gl_FragColor = vec4(min(col, 1.0), 1.0);
}`;

export const TOWER_VERT = /* glsl */ `
attribute float aPart;
attribute vec2 iCell;
attribute vec4 iTower; // x: time (-1 = vazio), y: altura, z: última jogada, w: opacidade
uniform float uTop;
varying float vPart;
varying float vH;
varying float vTeam;
varying float vLast;
varying float vAlpha;
varying float vEdge;
varying vec2 vLocal;
const float HEIGHT = 0.95;
void main() {
    float team = iTower.x;
    bool hidden = team < -0.5 || iTower.w < 0.003;
    // Partes: 0 brilho, 1 parede, 2 anel do chão, 3 base, 4 anéis (azul), 5 feixe (verde), 6 a 8 sinais vistos de cima
    if (aPart > 3.5 && aPart < 4.5 && team != 1.0) hidden = true;
    if (aPart > 4.5 && aPart < 5.5 && team != 2.0) hidden = true;
    if (aPart > 5.5 && uTop < 0.01) hidden = true;
    if (aPart > 6.5 && aPart < 7.5 && team != 1.0) hidden = true;
    if (aPart > 7.5 && team != 2.0) hidden = true;
    vPart = aPart; vTeam = team; vLast = iTower.z; vAlpha = iTower.w;
    vH = position.y;
    vLocal = position.xz;
    vec3 n = normalize(mat3(modelViewMatrix) * normal);
    vEdge = 1.0 - abs(n.z);
    vec3 p = vec3(position.x, position.y * HEIGHT * iTower.y, position.z);
    // A base cresce junto só no começo da subida.
    p.xz *= clamp(iTower.y * 2.5, 0.0, 1.0);
    p.xz += iCell;
    gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const TOWER_FRAG = /* glsl */ `
uniform vec3 uColor[3];
uniform vec3 uLight[3];
uniform float uTop;
varying float vPart;
varying float vH;
varying float vTeam;
varying float vLast;
varying float vAlpha;
varying float vEdge;
varying vec2 vLocal;
void main() {
    vec3 color = vTeam < 0.5 ? uColor[0] : (vTeam < 1.5 ? uColor[1] : uColor[2]);
    vec3 light = vTeam < 0.5 ? uLight[0] : (vTeam < 1.5 ? uLight[1] : uLight[2]);
    vec3 col = color;
    float a = 1.0;
    if (vPart < 0.5) {
        float d = clamp(1.0 - length(vLocal) / 0.82, 0.0, 1.0);
        a = d * d * mix(0.55, 0.85, vLast);
    } else if (vPart < 1.5) {
        float k = clamp(vH / 0.3, 0.0, 1.0);
        col = mix(light, color, k);
        a = vH < 0.3 ? mix(0.95, 0.8, k) : 0.8 * (1.0 - (vH - 0.3) / 0.7);
        a *= mix(0.62, 1.0, vEdge * vEdge);
        col += 0.22 * vEdge * vEdge * vEdge * light;
        if (!gl_FrontFacing) a *= 0.5;
    } else if (vPart < 2.5) {
        col = mix(color, vec3(1.0), vLast);
    } else if (vPart < 3.5) {
        col = light;
    } else if (vPart < 4.5) {
        col = light; a = 0.9 * (1.0 - 0.6 * uTop);
    } else if (vPart < 5.5) {
        col = light; a = 0.95 * (1.0 - 0.45 * vH);
    } else if (vPart < 6.5) {
        a = 0.4 * uTop;
    } else {
        col = light; a = 0.9 * uTop;
    }
    gl_FragColor = vec4(min(col, 1.0), a * vAlpha);
}`;

export const SLAB_VERT = /* glsl */ `
varying vec3 vPos;
varying vec3 vN;
void main() {
    vPos = position; vN = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const SLAB_FRAG = /* glsl */ `
uniform float uHalf;
uniform float uThick;
varying vec3 vPos;
varying vec3 vN;
void main() {
    vec3 col;
    vec2 k = (vPos.xz + uHalf) / (2.0 * uHalf);
    float down = clamp(-vPos.y / uThick, 0.0, 1.0);
    if (vN.y > 0.5) {
        vec2 e = min(k, 1.0 - k);
        vec2 w = max(fwidth(k), vec2(0.0001));
        vec2 line = 1.0 - smoothstep(w, w * 2.0, e);
        col = mix(vec3(0.141, 0.075, 0.373), vec3(1.0), 0.45 * max(line.x, line.y));
    } else if (abs(vN.z) > 0.5) {
        col = mix(vec3(0.227, 0.122, 0.659), vec3(0.0, 0.847, 0.941), k.x);
        col += 0.18 * (1.0 - smoothstep(0.0, 0.12, down));
    } else {
        col = mix(vec3(0.290, 0.102, 0.627), vec3(1.0, 0.435, 0.690), k.y);
        col += 0.18 * (1.0 - smoothstep(0.0, 0.12, down));
    }
    gl_FragColor = vec4(min(col, 1.0), 1.0);
}`;

/** Peças simples de efeito: a forma vem da geometria e o tipo escolhe o acabamento. */
export const FX_VERT = /* glsl */ `
uniform vec2 uScale;
varying vec2 vP;
void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * uScale, position.z, 1.0);
}`;

export const FX_FRAG = /* glsl */ `
uniform vec3 uTint;
uniform float uAlpha;
uniform int uKind; // 0 liso, 1 mancha redonda, 2 coluna de luz
varying vec2 vP;
void main() {
    float a = uAlpha;
    if (uKind == 1) { float d = clamp(1.0 - length(vP), 0.0, 1.0); a *= d; }
    if (uKind == 2) { float d = clamp(1.0 - abs(vP.x), 0.0, 1.0); a *= d * d; }
    gl_FragColor = vec4(uTint, a);
}`;

export const FLASH_VERT = /* glsl */ `
varying vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const FLASH_FRAG = /* glsl */ `
uniform vec2 uCenter;
uniform float uAspect;
uniform float uAlpha;
varying vec2 vNdc;
void main() {
    vec2 d = (vNdc - uCenter) * vec2(uAspect, 1.0);
    float r = length(d) / (1.0 + uAspect);
    vec3 col = r < 0.45
        ? mix(vec3(1.0), vec3(1.0, 0.31, 0.60), r / 0.45)
        : mix(vec3(1.0, 0.31, 0.60), vec3(0.353, 0.039, 0.290), clamp((r - 0.45) / 0.55, 0.0, 1.0));
    gl_FragColor = vec4(col, uAlpha);
}`;

export const SHARD_VERT = /* glsl */ `
attribute vec4 iShard; // direção x, y, tamanho, giro
uniform float uT;
uniform vec3 uOrigin;
varying float vFade;
void main() {
    float k = clamp((uT - 0.10) / 0.90, 0.0, 1.0);
    float go = 1.0 - pow(1.0 - k, 3.0);
    float a = iShard.w + go * 10.8;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * iShard.z;
    p += iShard.xy * go + vec2(0.0, -1.3 * k * k);
    vFade = uT < 0.10 ? 0.0 : 1.0 - k;
    vec4 view = viewMatrix * vec4(uOrigin, 1.0);
    gl_Position = projectionMatrix * (view + vec4(p, 0.0, 0.0));
}`;

export const SHARD_FRAG = /* glsl */ `
uniform vec3 uTint;
varying float vFade;
void main() { gl_FragColor = vec4(uTint, vFade); }`;
