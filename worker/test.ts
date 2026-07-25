
import { runInContainer } from "./dockerRunner";
import fs from "fs";
import path from "path";

const dir = path.join(__dirname, "code", "test123");
fs.mkdirSync(dir, { recursive: true });
fs.chmodSync(dir, 0o777);
fs.writeFileSync(path.join(dir, "main.py"), "print('hello from container')");

runInContainer(dir, ["python3", "main.py"]).then(console.log);