// The AI Detective: the student's drone, from the same family as the probe of missions 1 to 3 (cream, brass and teal), with a big
// lens in front, two rotors and a search light.
import * as THREE from 'three';

export interface Drone { group: THREE.Group; hull: THREE.Group; rotors: THREE.Object3D[]; beam: THREE.Group; light: { value: number }; glass: THREE.MeshBasicMaterial }

export function makeDrone(): Drone {
  const group = new THREE.Group(), hull = new THREE.Group();
  const paint = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.36, emissive: color, emissiveIntensity: 0.10, ...o });
  const cream = paint('#fff3d6'), brass = paint('#e8b04a', { metalness: 0.5, emissiveIntensity: 0.2 }), teal = paint('#1f7f78', { emissiveIntensity: 0.25 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = hull) => { const k = new THREE.Mesh(g, m); k.position.set(x, y, z); to.add(k); return k; };
  // the nose points to +z
  add(new THREE.CapsuleGeometry(0.5, 0.55, 12, 28).rotateX(Math.PI / 2), cream);
  for (const z of [0.12, -0.34]) add(new THREE.TorusGeometry(0.515, 0.062, 10, 36), brass, 0, 0, z);
  add(new THREE.TorusGeometry(0.36, 0.07, 12, 40), brass, 0, 0.02, 0.80);
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.7, 1.6) });
  add(new THREE.SphereGeometry(0.34, 28, 14, 0, Math.PI * 2, 0, 1.1).rotateX(Math.PI / 2), glass, 0, 0.02, 0.66);
  const dome = add(new THREE.SphereGeometry(0.33, 28, 20), new THREE.MeshPhysicalMaterial({ color: '#8ff5e4', roughness: 0.05, transparent: true, opacity: 0.82, emissive: '#2fd6bd', emissiveIntensity: 0.6, clearcoat: 1 }), 0, 0.42, 0.02);
  dome.scale.set(1, 0.82, 1.1);
  const fin = add(new THREE.SphereGeometry(0.30, 16, 10), teal, 0, 0.34, -0.66); fin.scale.set(0.16, 1.05, 0.7);
  add(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.7, 0.35) }), 0, 0.68, -0.70);
  const rotors: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const arm = add(new THREE.SphereGeometry(0.3, 16, 10), teal, s * 0.72); arm.scale.set(1.5, 0.2, 0.6);
    add(new THREE.TorusGeometry(0.42, 0.04, 8, 40).rotateX(Math.PI / 2), brass, s * 1.12, 0.12);
    add(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 12), brass, s * 1.12, 0.10);
    add(new THREE.CircleGeometry(0.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8ff5e4', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), s * 1.12, 0.14);
    const spin = new THREE.Group(); spin.position.set(s * 1.12, 0.15, 0);
    for (const k of [0, 1]) { const b = add(new THREE.BoxGeometry(0.76, 0.015, 0.075), cream, 0, 0, 0, spin); b.rotation.y = k * Math.PI / 2; }
    hull.add(spin); rotors.push(spin);
  }
  // the search light: a cone that starts in the lens; it turns by itself towards the nearest phone
  const light = { value: 0.1 }, beam = new THREE.Group();
  beam.add(new THREE.Mesh(new THREE.ConeGeometry(0.26, 1, 40, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uLight: light },
    vertexShader: 'varying vec2 v; varying float s; void main() { v = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); s = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz))); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform float uLight; varying vec2 v; varying float s; void main() { gl_FragColor = vec4(vec3(0.35, 1.0, 0.92) * pow(v.y, 1.7) * uLight * smoothstep(0.0, 0.6, s), 1.0); }',
  })));
  group.add(hull, beam);
  return { group, hull, rotors, beam, light, glass };
}
