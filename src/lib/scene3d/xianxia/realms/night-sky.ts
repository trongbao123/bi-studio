import { DoubleSide, Mesh, ShaderMaterial, SphereGeometry, type IUniform, type Vector3 } from "three";
import { MOON_DISTANCE, MOON_RADIUS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { MOON_FRAGMENT, MOON_VERTEX, SKY_VERTEX, skyFragment } from "@/lib/scene3d/xianxia/shaders/sky.glsl";
import { SKY_PALETTE, type SkyPalette } from "@/lib/scene3d/xianxia/shaders/sky-palette";

const SKY_RENDER_ORDER = -10;
const MOON_RENDER_ORDER = -9;
const SPHERE_SEGMENTS = { width: 48, height: 32 };

/** Vòm trời đêm theo hướng trăng `moon` và bảng màu `palette` (mặc định xanh ngọc–chàm của Tiên cảnh); vẽ trước mọi thứ, không ghi độ sâu. */
export function createSkyDome(moon: IUniform<Vector3>, palette: SkyPalette = SKY_PALETTE): Mesh {
  const material = new ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: skyFragment(palette), uniforms: { uMoonDir: moon }, side: DoubleSide, depthTest: false, depthWrite: false });
  const sky = new Mesh(new SphereGeometry(1, SPHERE_SEGMENTS.width, SPHERE_SEGMENTS.height), material);
  sky.name = "sky";
  sky.frustumCulled = false;
  sky.renderOrder = SKY_RENDER_ORDER;
  return sky;
}

/** Đĩa trăng theo hướng `direction` (đơn vị); đi theo camera nên không có thị sai. */
export function createMoon(direction: Vector3): Mesh {
  const material = new ShaderMaterial({ vertexShader: MOON_VERTEX, fragmentShader: MOON_FRAGMENT, depthTest: false, depthWrite: false });
  const moon = new Mesh(new SphereGeometry(MOON_RADIUS, SPHERE_SEGMENTS.width, SPHERE_SEGMENTS.height), material);
  moon.name = "moon";
  moon.position.copy(direction).multiplyScalar(MOON_DISTANCE);
  moon.frustumCulled = false;
  moon.renderOrder = MOON_RENDER_ORDER;
  moon.onBeforeRender = (_renderer, _scene, camera) => {
    moon.position.copy(camera.position).addScaledVector(direction, MOON_DISTANCE);
    moon.updateMatrixWorld();
  };
  return moon;
}
