// Mode pengembangan: Tailwind --watch + server dengan node --watch, dalam satu perintah.
import { spawn } from 'node:child_process';
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const procs = [
  run('npx', ['tailwindcss', '-i', 'src/css/app.css', '-o', 'public/css/app.css', '--watch']),
  run(process.execPath, ['--env-file-if-exists=.env', '--watch', 'server.js']),
];
const stop = () => { procs.forEach((p) => p.kill()); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
