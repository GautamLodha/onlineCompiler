import Docker from "dockerode";
import fs from "fs";
import path from "path";
import os from "os";

const docker = new Docker(
  os.platform() === "win32"
    ? { host: "127.0.0.1", port: 2375 }
    : { socketPath: "/var/run/docker.sock" }
);

interface RunResult {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
}

export async function runInContainer(
  hostDir: string,
  cmd: string[],
  input: string = "",
  timeoutMs = 5000
): Promise<RunResult> {
  // write input to a file in the mounted dir instead of piping via attach
  if (input) {
    fs.writeFileSync(path.join(hostDir, "input.txt"), input);
  }

  const container = await docker.createContainer({
    Image: "code-runner:latest",
    Cmd: cmd,
    WorkingDir: "/code",
    User: "1000:1000",
    Tty: false,
    OpenStdin: false,   // no longer needed
    StdinOnce: false,
    HostConfig: {
      Binds: [`${hostDir}:/code`],
      Memory: 256 * 1024 * 1024,
      MemorySwap: 256 * 1024 * 1024,
      CpuQuota: 50000,
      CpuPeriod: 100000,
      PidsLimit: 64,
      NetworkMode: "none",
      ReadonlyRootfs: true,
      Tmpfs: { "/tmp": "size=16m" },
      CapDrop: ["ALL"],
      SecurityOpt: ["no-new-privileges"],
      AutoRemove: false,
    },
  });

  await container.start();

  let timedOut = false;
  const timer = setTimeout(async () => {
    timedOut = true;
    try {
      await container.kill();
    } catch (_) {}
  }, timeoutMs);

  const waitResult = await container.wait().catch(() => ({ StatusCode: -1 }));
  clearTimeout(timer);

  const logStream = await container.logs({ stdout: true, stderr: true });
  const { stdout, stderr } = demuxLogs(logStream as unknown as Buffer);

  await container.remove({ force: true }).catch(() => {});

  return {
    stdout,
    stderr,
    code: waitResult.StatusCode ?? null,
    timedOut,
  };
}

function demuxLogs(buffer: Buffer): { stdout: string; stderr: string } {
  let stdout = "";
  let stderr = "";
  let offset = 0;

  while (offset < buffer.length) {
    const streamType = buffer[offset];
    const size = buffer.readUInt32BE(offset + 4);
    const payload = buffer.slice(offset + 8, offset + 8 + size).toString("utf8");

    if (streamType === 1) stdout += payload;
    else if (streamType === 2) stderr += payload;

    offset += 8 + size;
  }

  return { stdout, stderr };
}