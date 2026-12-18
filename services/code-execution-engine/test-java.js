import { executeJava } from "./src/services/java.executor.js";

async function main() {
  const code = `
    import java.util.Scanner;

    public class Main {
      public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        int a = sc.nextInt();
        int b = sc.nextInt();

        System.out.println(a + b);
      }
    }
  `;

  // Input given to the Java program
  const input = "10\n20\n";

  const result = await executeJava(code, input);

  console.log(result);
}

main();
