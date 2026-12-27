import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import humanUrl from './assets/person.png?url&inline';
import type { Geometry, Inputs } from './geometry';

export class Model {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.001, 100);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private mesh?: THREE.InstancedMesh;
  private frame = new THREE.Group();
  private person: THREE.Mesh;
  private ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x777d73 }));
  private bounds = new THREE.Box3();
  private hearthHeight = 0;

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
    this.ground.rotation.x = -Math.PI / 2;
    const texture = new THREE.TextureLoader().load(humanUrl, () => this.render());
    texture.colorSpace = THREE.SRGBColorSpace;
    // Fit the visible pixels from head to feet, excluding transparent margins.
    texture.offset.set(153 / 887, 14 / 1774);
    texture.repeat.set(535 / 887, 1746 / 1774);
    const figure = new THREE.PlaneGeometry(1.75 * 535 / 1746, 1.75);
    figure.translate(0, .875, 0);
    this.person = new THREE.Mesh(figure, new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: .5 }));
    this.scene.add(light, this.frame, this.person, this.ground);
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
    const firstModel = !this.mesh;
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
    const height = (p.rows * p.height + (p.rows - 1) * p.joint) * scale;
    this.hearthHeight = height;
    this.person.scale.setScalar(1000 * scale);
    this.person.position.set(-.5 - 550 * scale, 0, 0);
    this.bounds.set(new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, height, .5));
    // Reserve room for the figure even while the embedded model is loading.
    this.bounds.expandByPoint(new THREE.Vector3(this.person.position.x - 350 * scale, 1750 * scale, -350 * scale));
    this.bounds.expandByPoint(new THREE.Vector3(this.person.position.x + 350 * scale, 0, 350 * scale));
    const size = this.bounds.getSize(new THREE.Vector3()).length();
    this.ground.scale.setScalar(size * 5);
    this.ground.position.y = -scale;
    if (firstModel) this.reset();
    else this.render();
  }

  reset() {
    const sphere = this.bounds.getBoundingSphere(new THREE.Sphere());
    const size = sphere.radius * 2;
    this.controls.target.set(0, this.hearthHeight / 2, 0);
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * this.host.clientWidth / Math.max(1, this.host.clientHeight)));
    const distance = (sphere.radius / Math.sin(Math.max(.01, fitFov)) * 1.1 + Math.abs(sphere.center.x)) * .4;
    this.camera.position.copy(new THREE.Vector3(1.25, .95, 1.45).normalize().multiplyScalar(distance).add(this.controls.target));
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

  private render() {
    this.person.rotation.y = Math.atan2(this.camera.position.x - this.person.position.x, this.camera.position.z - this.person.position.z);
    this.renderer.render(this.scene, this.camera);
  }
}
