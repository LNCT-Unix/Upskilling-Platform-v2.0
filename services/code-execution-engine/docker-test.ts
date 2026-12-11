import Docker from "dockerode";

const docker = new Docker({
  socketPath: "//./pipe/docker_engine"
});

async function main() {
  try {
    const info = await docker.info();

    console.log("Docker connection successful!");
    console.log("Docker version:", info.ServerVersion);
    console.log("Containers:", info.Containers);
    console.log("Operating system:", info.OperatingSystem);
  } catch (error) {
    console.error("Docker connection failed:", error);
  }
}

main();