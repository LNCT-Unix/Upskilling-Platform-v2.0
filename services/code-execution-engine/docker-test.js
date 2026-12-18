import { createDockerClient } from "./src/services/java.executor.js";

const docker = createDockerClient();

async function main() {
  try {
    const info = await docker.info();

    console.log("Docker connection successful!");
    console.log("Docker version:", info.ServerVersion);
    console.log("Containers:", info.Containers);
    console.log("Operating system:", info.OperatingSystem);
  } catch (error) {
    console.error("Docker connection failed:", error);
    process.exitCode = 1;
  }
}

main();
