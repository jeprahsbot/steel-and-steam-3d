// Sun, sky and reflections, shared by the map and the engine shed.
import * as THREE from 'three';

export const SKY = 0xc9d6dc;
/** 0 by day, 1 at dusk and at night: windows and lamps light up. Set by the atmosphere. */
export const DUSK = { value: 0 };
/** Towards the sun: from the left of the screen, a little to the front. */
export const SUN_DIR = new THREE.Vector3(-0.62, 0.86, 0.42).normalize();

/** A painted sky for shiny things to reflect: blue above, bright at the horizon, green below, with a sun. */
export function skyReflection(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { sun: { value: SUN_DIR } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun;
      void main() {
        vec3 n = normalize(d);
        vec3 c = mix(vec3(0.72, 0.80, 0.86), vec3(0.20, 0.38, 0.68), smoothstep(0.0, 0.7, n.y));
        c = mix(c, vec3(0.17, 0.17, 0.09), smoothstep(0.02, -0.08, n.y));
        float cl = sin(n.x * 7.0 + 1.0) * sin(n.z * 6.0) * sin(n.y * 9.0 + n.x * 4.0);
        c = mix(c, vec3(1.0), smoothstep(0.25, 0.8, cl) * smoothstep(0.05, 0.3, n.y) * 0.7);
        c += vec3(1.0, 0.86, 0.62) * 9.0 * smoothstep(0.985, 0.998, dot(n, sun));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m);
  s.add(ball);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.01).texture;
  p.dispose();
  return t;
}

export function makeRenderer(canvas?: HTMLCanvasElement): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.12;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}

export function makeSun(size = 2048): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(0xfff0d6, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 3;
  return sun;
}
