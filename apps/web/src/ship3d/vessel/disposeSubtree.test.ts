import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { disposeSubtree } from "./materials";

/**
 * The scene disposer used to filter on `THREE.Mesh || THREE.InstancedMesh` and so leaked
 * every GPU resource attached to anything else. These tests build one object of each kind,
 * spy on the dispose calls, and assert the traversal reaches all of them.
 *
 * The regression this pins is concrete: `THREE.Line` and `THREE.LineSegments` extend
 * `Object3D`, NOT `Mesh`, so the old `instanceof THREE.Mesh` check skipped the hull line
 * work, the centerline, the lever-arm line and the waterline ring outright.
 */

describe("disposeSubtree", () => {
  it("disposes geometry and material on Line and LineSegments, not just Mesh", () => {
    const root = new THREE.Group();

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
    const segments = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial());
    root.add(mesh, line, segments);

    // The old filter keyed on `instanceof THREE.Mesh`; neither of these is one.
    expect(line instanceof THREE.Mesh).toBe(false);
    expect(segments instanceof THREE.Mesh).toBe(false);

    const spies = [
      mesh.geometry,
      mesh.material,
      line.geometry,
      line.material,
      segments.geometry,
      segments.material,
    ].map((resource) => vi.spyOn(resource, "dispose"));

    disposeSubtree(root);

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("disposes a Sprite's material and its texture", () => {
    // A DataTexture rather than a CanvasTexture: this suite runs without a DOM, and the
    // disposal path under test is identical for any Texture subclass.
    const root = new THREE.Group();
    const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const material = new THREE.SpriteMaterial({ map: texture });
    const sprite = new THREE.Sprite(material);
    root.add(sprite);

    const textureSpy = vi.spyOn(texture, "dispose");
    const materialSpy = vi.spyOn(material, "dispose");

    disposeSubtree(root);

    expect(materialSpy).toHaveBeenCalledTimes(1);
    expect(textureSpy).toHaveBeenCalledTimes(1);
  });

  it("disposes a texture held under an unexpected map-slot name", () => {
    // collectMaterialTextures walks property names ending in `map`, so a PBR extension
    // material's clearcoat map is freed without anyone maintaining a slot list.
    const root = new THREE.Group();
    const clearcoatMap = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const material = new THREE.MeshPhysicalMaterial({ clearcoatMap });
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));

    const spy = vi.spyOn(clearcoatMap, "dispose");
    disposeSubtree(root);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("disposes shared geometry exactly once across siblings", () => {
    // The basin builds two long walls from one geometry and two short walls from another.
    // Disposing per-object would fire the same dispose twice.
    const root = new THREE.Group();
    const shared = new THREE.BoxGeometry();
    root.add(new THREE.Mesh(shared, new THREE.MeshBasicMaterial()));
    root.add(new THREE.Mesh(shared, new THREE.MeshBasicMaterial()));

    const spy = vi.spyOn(shared, "dispose");
    disposeSubtree(root);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("handles materials given as arrays without throwing", () => {
    const root = new THREE.Group();
    const a = new THREE.MeshBasicMaterial();
    const b = new THREE.MeshBasicMaterial();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), [a, b]));

    const spies = [a, b].map((m) => vi.spyOn(m, "dispose"));
    expect(() => disposeSubtree(root)).not.toThrow();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("reaches deeply nested objects", () => {
    const root = new THREE.Group();
    const deep = new THREE.Group();
    const deeper = new THREE.Group();
    const inner = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
    deeper.add(inner);
    deep.add(deeper);
    root.add(deep);

    const spy = vi.spyOn(inner.geometry, "dispose");
    disposeSubtree(root);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
