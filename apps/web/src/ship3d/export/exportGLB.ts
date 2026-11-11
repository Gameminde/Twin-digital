import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

const EXPORT_GROUPS = new Set([
  "HULL",
  "DECK",
  "SUPERSTRUCTURE",
  "CONTAINERS",
  "FITTINGS",
  "PROPULSION",
]);

/**
 * Deep-clone mesh geometry/materials for export.
 *
 * Object3D.clone(true) alone shares geometry/material references with the live
 * viewer. Disposing those clones after export would therefore dispose the live
 * ship as well. This function gives the export tree its own disposable GPU data.
 */
function cloneForExport(source: THREE.Object3D): THREE.Object3D {
  const cloned = source.clone(true);

  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      obj.geometry = obj.geometry.clone();

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => m.clone());
      } else {
        obj.material = obj.material.clone();
      }
    }
  });

  return cloned;
}

function collectExportRoot(visualRoot: THREE.Group): THREE.Group {
  const root = new THREE.Group();
  root.name = "VESSEL_MODEL_1_100";

  for (const child of visualRoot.children) {
    if (EXPORT_GROUPS.has(child.name)) {
      root.add(cloneForExport(child));
    }
  }

  return root;
}

function disposeExportRoot(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) mat.dispose();
      // Textures are intentionally NOT disposed: cloned materials share maps
      // with the live viewer, and exporter does not require ownership transfer.
    }
  });
}

export async function exportGLB(visualRoot: THREE.Group): Promise<void> {
  const exporter = new GLTFExporter();
  const root = collectExportRoot(visualRoot);

  try {
    const data = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        root,
        (result) => {
          if (result instanceof ArrayBuffer) resolve(result);
          else reject(new Error("GLB export did not return a binary buffer."));
        },
        (err) => reject(err),
        {
          binary: true,
          onlyVisible: true,
          truncateDrawRange: true,
        },
      );
    });

    const blob = new Blob([data], { type: "model/gltf-binary" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "VESSEL_MODEL_1_100.glb";
    a.click();

    // Let the browser start the download before revoking the object URL.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  } finally {
    disposeExportRoot(root);
  }
}
