import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Geometry, Inputs } from './geometry';

export class Model {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.001, 100);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private mesh?: THREE.InstancedMesh;
  private frame = new THREE.Group();
  private height = 0;
  private radius = 1;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xedece7);
    this.host.append(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.addEventListener('change', () => this.render());
    this.controls.listenToKeyEvents(host);
    this.scene.add(new THREE.HemisphereLight(0xfff8e9, 0x6a746b, 2.4));
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(3, 5, 2);
    this.scene.add(light, this.frame);
    new ResizeObserver(() => this.resize()).observe(host);
    host.addEventListener('keydown', e => {
      if (e.key === '+' || e.key === '−' || e.key === '-') {
        e.preventDefault();
        const scale = e.key === '+' ? 0.85 : 1.18;
        this.camera.position.sub(this.controls.target).multiplyScalar(scale).add(this.controls.target);
        this.controls.update();
      }
    });
  }

  update(p: Inputs, g: Geometry) {
    if (g.total > 200_000) throw new Error('Для 3D-модели уменьшите количество блоков до 200 000.');
    if (this.mesh) {
      this.frame.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.mesh.dispose();
    }
    const scale = 1 / g.vertices;
    const shape = new THREE.Shape();
    g.polygon.forEach(([x, y], i) => i ? shape.lineTo(x * scale, y * scale) : shape.moveTo(x * scale, y * scale));
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: p.height * scale, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    // Flat brick faces preserve the calculated dimensions.
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88 });
    this.mesh = new THREE.InstancedMesh(geometry, material, g.total);
    const transform = new THREE.Object3D();
    const colors = [0xa66c4e, 0xb47c59, 0xbd8864, 0xa97759, 0xc28b68];
    let index = 0;
    for (let row = 0; row < p.rows; row++) {
      transform.position.y = row * (p.height + p.joint) * scale;
      for (let block = 0; block < g.n; block++) {
        transform.rotation.y = (block + (row % 2) / 2) * 2 * Math.PI / g.n;
        transform.updateMatrix();
        this.mesh.setMatrixAt(index, transform.matrix);
        this.mesh.setColorAt(index, new THREE.Color(colors[(block + 3 * row) % colors.length]));
        index++;
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.frame.add(this.mesh);
    this.height = (p.rows * p.height + (p.rows - 1) * p.joint) * scale;
    this.radius = .5;
    this.reset();
  }

  reset() {
    const size = Math.max(this.radius * 2, this.height);
    this.controls.target.set(0, this.height / 2, 0);
    this.camera.position.set(size * 1.25, this.height / 2 + size * .95, size * 1.45);
    this.camera.far = Math.max(100, size * 20);
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = size * 15;
    this.controls.update();
    this.resize();
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  private render() { this.renderer.render(this.scene, this.camera); }
}
