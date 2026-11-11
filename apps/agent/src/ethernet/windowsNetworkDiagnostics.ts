import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export interface NetworkInterfaceInfo {
  name: string;
  description: string;
  status: string;
  linkSpeed: string;
  ipv4Addresses: string[];
}

export interface WindowsNetworkDiagnosticResult {
  adapters: NetworkInterfaceInfo[];
  ekinoxPingReachable: boolean;
  hasLinkLocalSubnet: boolean;
  suggestedAdapter?: string;
}

export async function runWindowsNetworkDiagnostics(): Promise<WindowsNetworkDiagnosticResult> {
  const result: WindowsNetworkDiagnosticResult = {
    adapters: [],
    ekinoxPingReachable: false,
    hasLinkLocalSubnet: false
  };

  if (process.platform !== "win32") {
    return result;
  }

  try {
    const psCmd = `Get-NetIPAddress -AddressFamily IPv4 | Select-Object InterfaceAlias,IPAddress,PrefixLength | ConvertTo-Json -Compress`;
    const { stdout } = await execAsync(`powershell -NoProfile -Command "${psCmd}"`);
    if (stdout.trim()) {
      const parsed = JSON.parse(stdout);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item.IPAddress?.startsWith("169.254.")) {
          result.hasLinkLocalSubnet = true;
          result.suggestedAdapter = item.InterfaceAlias;
        }
      }
    }
  } catch (err) {
    // Non-fatal if PowerShell command fails
  }

  return result;
}
