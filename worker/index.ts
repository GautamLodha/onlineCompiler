import { Worker } from "bullmq";
import fs from "fs";
import path from "path";
import { runInContainer } from "./dockerRunner";

const codeDir = path.join(__dirname, "code");
if (!fs.existsSync(codeDir)) {
  fs.mkdirSync(codeDir, { recursive: true });
}

function makeJobDir(jobId: string): string {
  const dir = path.join(codeDir, jobId);
  fs.mkdirSync(dir, { recursive: true });
  fs.chmodSync(dir, 0o777); // container's non-root user (uid 1000) needs write access
  return dir;
}

function cleanup(dir: string) {
  fs.rm(dir, { recursive: true, force: true }, () => { });
}

function readIfExists(filePath: string): string {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
}

const worker = new Worker(
  "problems",
  async (job) => {
    const { code, language, input } = job.data;
    const jobId = String(job.id);
    const jobDir = makeJobDir(jobId);

    try {
      if (language === "python") {
        fs.writeFileSync(path.join(jobDir, "main.py"), code);
        const result = await runInContainer(
          jobDir,
          ["sh", "-c", input ? "python3 main.py < input.txt" : "python3 main.py"],
          input
        );

        if (result.timedOut) return { status: "timeout", error: "Execution took too long" };
        if (result.code !== 0) return { status: "runtime_error", error: result.stderr };
        return { status: "success", output: result.stdout };
      }

      if (language === "c++") {
        fs.writeFileSync(path.join(jobDir, "main.cpp"), code);
        const runCmd = input
          ? "g++ main.cpp -o main -O2 2> compile_err.log && ./main < input.txt"
          : "g++ main.cpp -o main -O2 2> compile_err.log && ./main";
        const result = await runInContainer(jobDir, ["sh", "-c", runCmd], input);

        const compileErr = readIfExists(path.join(jobDir, "compile_err.log"));
        if (compileErr.trim() && result.code !== 0) {
          return { status: "compile_error", error: compileErr };
        }

        if (result.timedOut) return { status: "timeout", error: "Execution took too long" };
        if (result.code !== 0) return { status: "runtime_error", error: result.stderr };
        return { status: "success", output: result.stdout };
      }

      if (language === "java") {
        fs.writeFileSync(path.join(jobDir, "Main.java"), code);
        const runCmd = input
          ? "javac Main.java 2> compile_err.log && java Main < input.txt"
          : "javac Main.java 2> compile_err.log && java Main";
        const result = await runInContainer(jobDir, ["sh", "-c", runCmd], input);

        const compileErr = readIfExists(path.join(jobDir, "compile_err.log"));
        if (compileErr.trim() && result.code !== 0) {
          return { status: "compile_error", error: compileErr };
        }

        if (result.timedOut) return { status: "timeout", error: "Execution took too long" };
        if (result.code !== 0) return { status: "runtime_error", error: result.stderr };
        return { status: "success", output: result.stdout };
      }
      if (language === "js") {
        fs.writeFileSync(path.join(jobDir, "main.js"), code);
        const runCmd = input ? "node main.js < input.txt" : "node main.js";
        const result = await runInContainer(jobDir, ["sh", "-c", runCmd], input);
      
        if (result.timedOut) return { status: "timeout", error: "Execution took too long" };
        if (result.code !== 0) return { status: "runtime_error", error: result.stderr };
        return { status: "success", output: result.stdout };
      }

      throw new Error(`Unsupported language: ${language}`);
    } finally {
      cleanup(jobDir);
    }
  },
  { connection: { host: "127.0.0.1", port: 6379 }, concurrency: 1 }
);

worker.on("completed", (job, result) => {
  console.log(`✅ Job ${job.id}:`, result);
});

worker.on("failed", (job, err) => {
  console.log(`❌ Job ${job?.id} failed:`, err.message);
});