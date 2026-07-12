import { Worker } from "bullmq";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";

const codeDir = path.join(__dirname, "code");
if (!fs.existsSync(codeDir)) {
  fs.mkdirSync(codeDir, { recursive: true });
}

const TIMEOUT_MS = 5000;

function runCommand(
  command: string,
  args: string[],
  input: string = "",
  timeoutMs = TIMEOUT_MS
): Promise<{ stdout: string; stderr: string; code: number | null; timedOut: boolean }> {
  return new Promise((resolve) => {
    const proc = spawn(command, args);
    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs);

    if (input) proc.stdin.write(input);
    proc.stdin.end();

    proc.stdout.on("data", (chunk) => (stdout += chunk.toString()));
    proc.stderr.on("data", (chunk) => (stderr += chunk.toString()));

    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code, timedOut });
    });

    proc.on("error", (err) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: err.message, code: -1, timedOut: false });
    });
  });
}

function cleanup(paths: string[]) {
  for (const p of paths) {
    fs.rm(p, { recursive: true, force: true }, () => {}); // recursive: true handles Java's folder case
  }
}

const worker = new Worker(
  "problems",
  async (job) => {
    const { code, language, input } = job.data;
    const jobId = job.id;

    if (language === "js") {
      const filePath = path.join(codeDir, `${jobId}.js`);
      fs.writeFileSync(filePath, code);

      const result = await runCommand("node", [filePath], input);
      cleanup([filePath]);

      if (result.timedOut) return { status: "timeout", error: "Execution took too long" };
      if (result.code !== 0) return { status: "runtime_error", error: result.stderr };
      return { status: "success", output: result.stdout };
    }

    if (language === "python") {
      const filePath = path.join(codeDir, `${jobId}.py`);
      fs.writeFileSync(filePath, code);

      const result = await runCommand("python3", [filePath], input);
      cleanup([filePath]);

      if (result.timedOut) return { status: "timeout", error: "Execution took too long" };
      if (result.code !== 0) return { status: "runtime_error", error: result.stderr };
      return { status: "success", output: result.stdout };
    }

    if (language === "c++") {
      const sourcePath = path.join(codeDir, `${jobId}.cpp`);
      const outputPath = path.join(codeDir, `${jobId}_bin`);
      fs.writeFileSync(sourcePath, code);

      const compileResult = await runCommand("g++", [sourcePath, "-o", outputPath]);
      if (compileResult.code !== 0) {
        cleanup([sourcePath, outputPath]);
        return { status: "compile_error", error: compileResult.stderr };
      }

      const runResult = await runCommand(outputPath, [], input);
      cleanup([sourcePath, outputPath]);

      if (runResult.timedOut) return { status: "timeout", error: "Execution took too long" };
      if (runResult.code !== 0) return { status: "runtime_error", error: runResult.stderr };
      return { status: "success", output: runResult.stdout };
    }

    if (language === "java") {
      const jobDir = path.join(codeDir, jobId);
      fs.mkdirSync(jobDir, { recursive: true });

      const sourcePath = path.join(jobDir, "Main.java");
      fs.writeFileSync(sourcePath, code);

      const compileResult = await runCommand("javac", [sourcePath]);
      if (compileResult.code !== 0) {
        cleanup([jobDir]);
        return { status: "compile_error", error: compileResult.stderr };
      }

      const runResult = await runCommand("java", ["-cp", jobDir, "Main"], input);
      cleanup([jobDir]);

      if (runResult.timedOut) return { status: "timeout", error: "Execution took too long" };
      if (runResult.code !== 0) return { status: "runtime_error", error: runResult.stderr };
      return { status: "success", output: runResult.stdout };
    }

    throw new Error(`Unsupported language: ${language}`);
  },
  { connection: { host: "127.0.0.1", port: 6379 }, concurrency: 1 }
);

worker.on("completed", (job, result) => {
  console.log(`✅ Job ${job.id}:`, result);
});

worker.on("failed", (job, err) => {
  console.log(`❌ Job ${job?.id} failed:`, err.message);
});