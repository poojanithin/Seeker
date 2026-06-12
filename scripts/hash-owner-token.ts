import { createHash } from "node:crypto";

const token = process.argv[2];

if (!token || token.length < 32) {
  console.error("Pass an owner token that is at least 32 characters long.");
  process.exit(1);
}

console.log(createHash("sha256").update(token, "utf8").digest("hex"));
