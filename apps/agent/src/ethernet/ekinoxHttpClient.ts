import type { EthernetConnectionState } from "@sbg-ops/types";

export interface EkinoxHealthResult {
  url: string;
  reachable: boolean;
  status?: number;
  responseTimeMs?: number;
  error?: string;
  isHttps: boolean;
}

export class EkinoxHttpClient {
  private targetUrl: string;

  constructor(targetUrl = "http://169.254.92.68/") {
    this.targetUrl = targetUrl;
  }

  setTargetUrl(url: string) {
    this.targetUrl = url;
  }

  async checkHealth(): Promise<EkinoxHealthResult> {
    const isHttps = this.targetUrl.toLowerCase().startsWith("https://");
    const startTime = Date.now();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      const response = await fetch(this.targetUrl, {
        method: "GET",
        signal: controller.signal,
        headers: {
          Accept: "*/*",
          "User-Agent": "SBG-Ops-Dashboard/1.0"
        }
      });

      clearTimeout(timeoutId);
      const responseTimeMs = Date.now() - startTime;

      return {
        url: this.targetUrl,
        reachable: response.status < 500,
        status: response.status,
        responseTimeMs,
        isHttps
      };
    } catch (err: any) {
      const responseTimeMs = Date.now() - startTime;
      return {
        url: this.targetUrl,
        reachable: false,
        responseTimeMs,
        error: err.name === "AbortError" ? "Connection timed out (3s)" : err.message,
        isHttps
      };
    }
  }

  async toConnectionState(): Promise<EthernetConnectionState> {
    const health = await this.checkHealth();
    let diagnosis: string | undefined;

    if (health.isHttps) {
      diagnosis = "Ekinox default web server uses HTTP, not HTTPS. Change target to http://...";
    } else if (!health.reachable) {
      diagnosis = `Unable to reach ${this.targetUrl} (${health.error || "No response"}). Verify link-local IP 169.254.92.69/16 on Ethernet adapter.`;
    }

    return {
      enabled: true,
      targetUrl: this.targetUrl,
      reachable: health.reachable,
      lastHttpStatus: health.status,
      responseTimeMs: health.responseTimeMs,
      diagnosis
    };
  }
}
