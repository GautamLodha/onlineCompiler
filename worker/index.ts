// console.log("Hello via Bun!");
import { createClient } from "redis";
const client = createClient()
client.connect()