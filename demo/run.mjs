// `npm run demo`: the whole game on this computer, without any account.
// Another port: `npm run demo -- 3100`.
import { spawn } from "node:child_process";
import { HOST, startSupabase } from "./supabase.mjs";

const port = process.argv[2] ?? process.env.PORT ?? "3000";
const supabase = await startSupabase();

console.log(`
  Quiz Night, just for trying it out
  ----------------------------------
  Host     http://localhost:${port}/admin/login
           ${HOST.email}  /  ${HOST.password}
  Players  http://localhost:${port}   (every new tab is another player)

  Nothing is kept: quizzes and games are gone when you stop it with Ctrl+C.
`);

const app = spawn("npx", ["next", "dev", "-p", port], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabase.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.key },
});
const stop = async () => {
  app.kill();
  await supabase.close();
  process.exit();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
app.on("exit", stop);
