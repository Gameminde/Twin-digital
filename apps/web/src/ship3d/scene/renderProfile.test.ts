import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_RENDER_PROFILE,
  FIELD_LITE_RENDER_PROFILE,
  LAB_HIGH_RENDER_PROFILE,
  createPerformanceGuard,
  detectRenderProfile,
  resolveRenderProfile,
} from "./renderProfile";

describe("RenderProfile v2", () => {
  it("uses lab-high as DEFAULT_RENDER_PROFILE with antialias, 2048px soft shadows, DPR<=2 and 60 FPS", () => {
    expect(DEFAULT_RENDER_PROFILE).toBe(LAB_HIGH_RENDER_PROFILE);
    expect(DEFAULT_RENDER_PROFILE.id).toBe("lab-high");
    expect(DEFAULT_RENDER_PROFILE.waterQuality).toBe("high");
    expect(DEFAULT_RENDER_PROFILE.antialias).toBe(true);
    expect(DEFAULT_RENDER_PROFILE.shadowMap).toBe(true);
    expect(DEFAULT_RENDER_PROFILE.shadowMapSize).toBe(2048);
    expect(DEFAULT_RENDER_PROFILE.shadowMapType).toBe(THREE.PCFSoftShadowMap);
    expect(DEFAULT_RENDER_PROFILE.pixelRatioCap).toBe(2);
    expect(DEFAULT_RENDER_PROFILE.maxFps).toBe(60);
  });

  it("provides a lighter field-lite fallback preset for Intel HD 4600", () => {
    expect(FIELD_LITE_RENDER_PROFILE.id).toBe("field-lite");
    expect(FIELD_LITE_RENDER_PROFILE.waterQuality).toBe("field");
    expect(FIELD_LITE_RENDER_PROFILE.antialias).toBe(false);
    expect(FIELD_LITE_RENDER_PROFILE.shadowMap).toBe(false);
    expect(FIELD_LITE_RENDER_PROFILE.pixelRatioCap).toBeLessThanOrEqual(1.25);
    expect(FIELD_LITE_RENDER_PROFILE.maxFps).toBeLessThanOrEqual(30);
  });

  it("auto-detects field-lite on Intel HD 4600, software rasterizers, or non-WebGL2", () => {
    expect(
      detectRenderProfile({ rendererString: "ANGLE (Intel, Intel(R) HD Graphics 4600 Direct3D11 vs_5_0 ps_5_0)" }).id,
    ).toBe("field-lite");
    expect(detectRenderProfile({ rendererString: "Google SwiftShader" }).id).toBe("field-lite");
    expect(detectRenderProfile({ isWebGL2: false }).id).toBe("field-lite");
    expect(detectRenderProfile({ maxTextureSize: 2048 }).id).toBe("field-lite");

    expect(
      detectRenderProfile({
        rendererString: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)",
        maxTextureSize: 16384,
        isWebGL2: true,
      }).id,
    ).toBe("lab-high");
  });

  it("supports toggling explicitly between lab-high, field-lite, and auto", () => {
    expect(resolveRenderProfile("field-lite").id).toBe("field-lite");
    expect(resolveRenderProfile("lab-high", { rendererString: "Intel(R) HD Graphics 4600" }).id).toBe("lab-high");
    expect(resolveRenderProfile("auto", { rendererString: "Intel(R) HD Graphics 4600" }).id).toBe("field-lite");
  });

  it("triggers performance fallback only after sustained low FPS", () => {
    const onFallback = vi.fn();
    const guard = createPerformanceGuard({ lowFpsThreshold: 20, sustainedMs: 1000, onFallback });

    // Single slow frame (100 ms = 10 FPS) should not trigger fallback immediately
    expect(guard.recordFrame(100)).toBeNull();
    expect(onFallback).not.toHaveBeenCalled();

    // Recovering to 60 FPS drains accumulator
    for (let i = 0; i < 10; i += 1) {
      expect(guard.recordFrame(16.7)).toBeNull();
    }

    // Sustained 10 FPS for >= 1000 ms triggers downgrade once
    let result: string | null = null;
    for (let i = 0; i < 12; i += 1) {
      result = guard.recordFrame(100) ?? result;
    }
    expect(result).toBe("field-lite");
    expect(onFallback).toHaveBeenCalledTimes(1);
  });
});
